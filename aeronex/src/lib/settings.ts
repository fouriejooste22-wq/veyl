import type { FuelPolicy } from "./calc/fuel";

export interface UserSettings {
  massUnit: "kg" | "lb";
  simbriefUsername: string;
  activePlanId: string | null;
  defaultAircraftId: string;
  fuelPolicy: FuelPolicy;
  showMagnetic: boolean;
  mapBasemap: "aeronex" | "openfreemap";
  platform: "pc" | "xbox" | "ps5";
}

export const DEFAULT_SETTINGS: UserSettings = {
  massUnit: "kg",
  simbriefUsername: "",
  activePlanId: null,
  defaultAircraftId: "tpl:A20N",
  fuelPolicy: { contingencyPct: 5, contingencyMinMinutes: 5, finalReserveMinutes: null, additionalKg: 0, extraKg: 0, taxiKg: null },
  showMagnetic: true,
  mapBasemap: "aeronex",
  platform: "pc",
};
