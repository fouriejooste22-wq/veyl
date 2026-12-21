import type { AircraftProfile, AircraftSpecs, EngineType, FuelType, PerformanceModel, WbConfig, Category, SpecValue } from "./types";

/**
 * AERONEX aircraft template catalogue.
 *
 * - `specs` values marked "published" are compiled from manufacturers' public documentation
 *   (airport-planning documents / type pages) for ONE common variant. Weight variants, options and
 *   operator configuration change them. They are reference values only — verify before relying on them.
 *   Values we could not confidently source are left `unset` rather than guessed.
 * - `perf` values are AERONEX simulator planning estimates (typical-mission averages), NOT certified
 *   performance data. Tune them to your simulator aircraft in Aircraft → Performance model.
 * - Loading stations / CG envelopes are only provided where a public reference exists (Cessna 172S POH);
 *   every other type requires the user to configure them before a CG is computed.
 */

const pub = (value: number | null, note?: string): SpecValue => ({ value, provenance: value == null ? "unset" : "published", note });
const unset = (note?: string): SpecValue => ({ value: null, provenance: "unset", note });

function specs(mtow: number | null, mlw: number | null, mzfw: number | null, fuelL: number | null, maxAlt: number | null, sourceNote: string, mmo?: number): AircraftSpecs {
  return {
    mtowKg: mtow == null ? unset() : pub(mtow),
    mlwKg: mlw == null ? unset() : pub(mlw),
    mzfwKg: mzfw == null ? unset() : pub(mzfw),
    fuelCapacityL: fuelL == null ? unset() : pub(fuelL),
    maxAltitudeFt: maxAlt == null ? unset() : pub(maxAlt),
    mmo: mmo == null ? undefined : pub(mmo),
    sourceNote,
  };
}

const noWb = (): WbConfig => ({
  armUnit: "m",
  emptyMassKg: null,
  emptyArm: null,
  stations: [],
  envelope: [],
  lemac: null,
  macLength: null,
  provenance: "unset",
  note: "Loading stations, arms and CG envelope are not configured. Enter them from your aircraft's (or simulator aircraft's) loading manual to compute CG.",
});

interface T {
  id: string; name: string; category: Category; icaoType: string; manufacturer: string;
  engineType: EngineType; engines: number; fuelType: FuelType; wake: "L" | "M" | "H" | "J";
  specs: AircraftSpecs; perf: PerformanceModel; oew: number | null; maxPax: number | null;
  notes?: string[]; simNotes?: string; wb?: WbConfig; equipment?: string;
}

function jetPerf(p: Partial<PerformanceModel> & Pick<PerformanceModel, "cruiseMach" | "cruiseFuelFlowKgH">): PerformanceModel {
  return {
    cruiseTasKt: null,
    climbTasKt: 380,
    climbRateFpm: 2000,
    climbFuelFlowKgH: p.cruiseFuelFlowKgH * 1.45,
    descentTasKt: 400,
    descentRateFpm: 2200,
    descentFuelFlowKgH: p.cruiseFuelFlowKgH * 0.35,
    holdingFuelFlowKgH: p.cruiseFuelFlowKgH * 0.85,
    taxiFuelKg: 200,
    ffPerTonneKgH: 0,
    referenceMassKg: null,
    ...p,
  };
}

const t = (x: T): AircraftProfile => ({
  id: x.id,
  templateId: x.id,
  name: x.name,
  category: x.category,
  icaoType: x.icaoType,
  manufacturer: x.manufacturer,
  engineType: x.engineType,
  engines: x.engines,
  fuelType: x.fuelType,
  wakeCategory: x.wake,
  equipment: x.equipment ?? (x.category === "General aviation" ? "SDG/C" : "SDE2E3FGHIJ1RWXY/LB1"),
  registration: "",
  specs: x.specs,
  perf: x.perf,
  operatingEmptyKg: x.oew,
  operatingEmptyProvenance: x.oew == null ? "unset" : "estimate",
  maxPassengers: x.maxPax,
  standardPaxMassKg: x.category === "General aviation" ? 77 : 84,
  standardBagMassKg: x.category === "General aviation" ? 10 : 13,
  wb: x.wb ?? noWb(),
  notes: x.notes ?? [],
  simNotes: x.simNotes,
});

const AIRBUS_SRC = "Airbus public aircraft characteristics (one common weight variant). Verify for your variant.";
const BOEING_SRC = "Boeing public airport planning data (one common variant). Verify for your variant.";

/** Cessna 172S loading reference (POH section 6). Arms in inches aft of datum. Example empty mass. */
const C172S_WB: WbConfig = {
  armUnit: "in",
  emptyMassKg: null,
  emptyArm: null,
  stations: [
    { id: "front", name: "Pilot & front passenger", kind: "seat", arm: 37, maxKg: null, unitMassKg: 77 },
    { id: "rear", name: "Rear passengers", kind: "seat", arm: 73, maxKg: null, unitMassKg: 77 },
    { id: "fuel", name: "Fuel (usable)", kind: "fuel", arm: 48, maxKg: 145 },
    { id: "bagA", name: "Baggage area A", kind: "baggage", arm: 95, maxKg: 54.4 },
    { id: "bagB", name: "Baggage area B", kind: "baggage", arm: 123, maxKg: 22.7 },
  ],
  // Normal category envelope, converted from lb: (1500 lb, 35.0) (1950, 35.0) (2550, 41.0) (2550, 47.3) (1500, 47.3)
  envelope: [
    [680.4, 35.0],
    [884.5, 35.0],
    [1156.7, 41.0],
    [1156.7, 47.3],
    [680.4, 47.3],
  ],
  lemac: null,
  macLength: null,
  provenance: "published",
  note: "Station arms and normal-category envelope from the Cessna 172S POH. Basic empty mass/arm are aircraft-specific — enter your aircraft's (or the simulator aircraft's) values. Baggage A + B combined limit 120 lb (54.4 kg).",
};

export const AIRCRAFT_TEMPLATES: AircraftProfile[] = [
  // ---------------- Airbus ----------------
  t({ id: "A318", name: "Airbus A318", category: "Airbus", icaoType: "A318", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(68000, 57500, 54500, 24210, 41000, AIRBUS_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2200 }), oew: 39500, maxPax: 132 }),
  t({ id: "A319", name: "Airbus A319ceo", category: "Airbus", icaoType: "A319", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(75500, 62500, 58500, 24210, 39800, AIRBUS_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2300 }), oew: 40800, maxPax: 156 }),
  t({ id: "A320", name: "Airbus A320ceo", category: "Airbus", icaoType: "A320", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(78000, 66000, 62500, 24210, 39800, AIRBUS_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2450 }), oew: 42600, maxPax: 180 }),
  t({ id: "A20N", name: "Airbus A320neo", category: "Airbus", icaoType: "A20N", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(79000, 67400, 64300, 23859, 39800, AIRBUS_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2150 }), oew: 44300, maxPax: 194,
    simNotes: "Default MSFS 2024 A320neo (iniBuilds/Asobo variants differ). Tune fuel flow against your aircraft's ECAM FF." }),
  t({ id: "A321", name: "Airbus A321ceo", category: "Airbus", icaoType: "A321", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(93500, 77800, 73800, 24050, 39800, AIRBUS_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2900, climbRateFpm: 1800 }), oew: 48500, maxPax: 220 }),
  t({ id: "A21N", name: "Airbus A321neo", category: "Airbus", icaoType: "A21N", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(97000, 79200, 75600, 23490, 39800, AIRBUS_SRC + " Standard tanks (ACTs not included).", 0.82), perf: jetPerf({ cruiseMach: 0.78, cruiseFuelFlowKgH: 2500, climbRateFpm: 1800 }), oew: 50500, maxPax: 244 }),
  t({ id: "A333", name: "Airbus A330-300", category: "Airbus", icaoType: "A333", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "H",
    specs: specs(242000, 187000, 175000, 139090, 41450, AIRBUS_SRC, 0.86), perf: jetPerf({ cruiseMach: 0.82, cruiseFuelFlowKgH: 5800, climbRateFpm: 1700, taxiFuelKg: 400 }), oew: 124500, maxPax: 440 }),
  t({ id: "A359", name: "Airbus A350-900", category: "Airbus", icaoType: "A359", manufacturer: "Airbus", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "H",
    specs: specs(283000, 207000, 195700, 141000, 43100, AIRBUS_SRC, 0.89), perf: jetPerf({ cruiseMach: 0.85, cruiseFuelFlowKgH: 5800, climbRateFpm: 1800, taxiFuelKg: 400 }), oew: 142000, maxPax: 440 }),
  // ---------------- Boeing ----------------
  t({ id: "B738", name: "Boeing 737-800", category: "Boeing", icaoType: "B738", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(79016, 66361, 62732, 26020, 41000, BOEING_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.785, cruiseFuelFlowKgH: 2450 }), oew: 41400, maxPax: 189 }),
  t({ id: "B38M", name: "Boeing 737 MAX 8", category: "Boeing", icaoType: "B38M", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(82191, 69309, 65952, 25816, 41000, BOEING_SRC, 0.82), perf: jetPerf({ cruiseMach: 0.79, cruiseFuelFlowKgH: 2150 }), oew: 45070, maxPax: 210 }),
  t({ id: "B748", name: "Boeing 747-8 Intercontinental", category: "Boeing", icaoType: "B748", manufacturer: "Boeing", engineType: "Turbofan", engines: 4, fuelType: "JETA1", wake: "H",
    specs: specs(447696, 312072, 295742, 238610, 43100, BOEING_SRC, 0.9), perf: jetPerf({ cruiseMach: 0.855, cruiseFuelFlowKgH: 10500, climbRateFpm: 1500, taxiFuelKg: 900 }), oew: 220000, maxPax: 467,
    simNotes: "MSFS 2024 default 747-8 Intercontinental. Tune fuel flow to the simulator model." }),
  t({ id: "B752", name: "Boeing 757-200", category: "Boeing", icaoType: "B752", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "M",
    specs: specs(115680, 89811, 84368, 43490, 42000, BOEING_SRC, 0.86), perf: jetPerf({ cruiseMach: 0.8, cruiseFuelFlowKgH: 3300, climbRateFpm: 2200 }), oew: 58400, maxPax: 239 }),
  t({ id: "B763", name: "Boeing 767-300ER", category: "Boeing", icaoType: "B763", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "H",
    specs: specs(186880, 145150, 133810, 91380, 43100, BOEING_SRC, 0.86), perf: jetPerf({ cruiseMach: 0.8, cruiseFuelFlowKgH: 4800, climbRateFpm: 1800, taxiFuelKg: 350 }), oew: 90000, maxPax: 290 }),
  t({ id: "B77W", name: "Boeing 777-300ER", category: "Boeing", icaoType: "B77W", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "H",
    specs: specs(351534, 251290, 237683, 181283, 43100, BOEING_SRC, 0.89), perf: jetPerf({ cruiseMach: 0.84, cruiseFuelFlowKgH: 7500, climbRateFpm: 1600, taxiFuelKg: 600 }), oew: 168000, maxPax: 396 }),
  t({ id: "B789", name: "Boeing 787-9", category: "Boeing", icaoType: "B789", manufacturer: "Boeing", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wake: "H",
    specs: specs(254011, 192777, 181437, 126372, 43100, BOEING_SRC, 0.9), perf: jetPerf({ cruiseMach: 0.85, cruiseFuelFlowKgH: 5400, climbRateFpm: 1800, taxiFuelKg: 400 }), oew: 128850, maxPax: 296 }),
  // ---------------- General aviation ----------------
  t({ id: "C172", name: "Cessna 172S Skyhawk", category: "General aviation", icaoType: "C172", manufacturer: "Cessna (Textron Aviation)", engineType: "Piston", engines: 1, fuelType: "AVGAS", wake: "L",
    specs: specs(1157, null, null, 201, 14000, "Cessna 172S POH: max takeoff 2,550 lb, usable fuel 53 US gal, service ceiling 14,000 ft."),
    perf: { cruiseMach: null, cruiseTasKt: 120, climbTasKt: 75, climbRateFpm: 600, climbFuelFlowKgH: 33, cruiseFuelFlowKgH: 25, descentTasKt: 125, descentRateFpm: 500, descentFuelFlowKgH: 18, holdingFuelFlowKgH: 22, taxiFuelKg: 4, ffPerTonneKgH: 0, referenceMassKg: null },
    oew: null, maxPax: 3, wb: C172S_WB, notes: ["Leaning, power setting and density altitude strongly affect fuel flow — tune the cruise fuel flow to your power setting."] }),
  t({ id: "C208", name: "Cessna 208B Grand Caravan", category: "General aviation", icaoType: "C208", manufacturer: "Cessna (Textron Aviation)", engineType: "Turboprop", engines: 1, fuelType: "JETA1", wake: "L",
    specs: specs(3969, null, null, 1268, 25000, "Cessna 208B public specifications: max takeoff 8,750 lb, usable fuel 335 US gal, max operating altitude 25,000 ft."),
    perf: { cruiseMach: null, cruiseTasKt: 170, climbTasKt: 110, climbRateFpm: 900, climbFuelFlowKgH: 200, cruiseFuelFlowKgH: 170, descentTasKt: 170, descentRateFpm: 1000, descentFuelFlowKgH: 110, holdingFuelFlowKgH: 130, taxiFuelKg: 15, ffPerTonneKgH: 0, referenceMassKg: null },
    oew: null, maxPax: 13 }),
  t({ id: "B350", name: "Beechcraft King Air 350", category: "General aviation", icaoType: "B350", manufacturer: "Beechcraft (Textron Aviation)", engineType: "Turboprop", engines: 2, fuelType: "JETA1", wake: "L",
    specs: specs(6804, null, null, 2040, 35000, "King Air 350 public specifications: max takeoff 15,000 lb, usable fuel 539 US gal, max certificated altitude 35,000 ft."),
    perf: { cruiseMach: null, cruiseTasKt: 300, climbTasKt: 180, climbRateFpm: 1800, climbFuelFlowKgH: 380, cruiseFuelFlowKgH: 290, descentTasKt: 280, descentRateFpm: 1800, descentFuelFlowKgH: 160, holdingFuelFlowKgH: 220, taxiFuelKg: 30, ffPerTonneKgH: 0, referenceMassKg: null },
    oew: null, maxPax: 11, simNotes: "MSFS 2024 includes a King Air 350i." }),
  t({ id: "DA40", name: "Diamond DA40 NG", category: "General aviation", icaoType: "DA40", manufacturer: "Diamond Aircraft", engineType: "Diesel piston", engines: 1, fuelType: "JETA1_DIESEL", wake: "L",
    specs: specs(1310, null, null, null, null, "Diamond DA40 NG: max takeoff mass 1,310 kg. Fuel capacity and ceiling depend on tank option — enter from your AFM."),
    perf: { cruiseMach: null, cruiseTasKt: 130, climbTasKt: 75, climbRateFpm: 650, climbFuelFlowKgH: 22, cruiseFuelFlowKgH: 17, descentTasKt: 130, descentRateFpm: 500, descentFuelFlowKgH: 10, holdingFuelFlowKgH: 14, taxiFuelKg: 2, ffPerTonneKgH: 0, referenceMassKg: null },
    oew: null, maxPax: 3 }),
];

export function getTemplate(id: string): AircraftProfile | undefined {
  return AIRCRAFT_TEMPLATES.find((a) => a.id === id);
}

/** Deep copy of a template ready to be customised by the user. */
export function instantiateTemplate(id: string, newId: string, registration = ""): AircraftProfile | undefined {
  const tpl = getTemplate(id);
  if (!tpl) return undefined;
  const copy: AircraftProfile = JSON.parse(JSON.stringify(tpl));
  copy.id = newId;
  copy.templateId = tpl.id;
  copy.registration = registration;
  return copy;
}
