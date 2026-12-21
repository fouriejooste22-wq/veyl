import type { WbConfig } from "../aircraft/types";

export interface StationLoad {
  stationId: string;
  massKg: number;
}

export interface WbPoint {
  label: string;
  massKg: number;
  arm: number;
  moment: number;
  macPct: number | null;
  inEnvelope: boolean | null;
}

export interface WbResult {
  ok: boolean;
  configured: boolean;
  missing: string[];
  rows: { name: string; massKg: number; arm: number; moment: number; overLimit: boolean }[];
  zeroFuel: WbPoint | null;
  takeoff: WbPoint | null;
  landing: WbPoint | null;
  warnings: string[];
}

/** Point-in-polygon (ray casting). Polygon points are [mass, arm]; test point uses (arm, mass) axes. */
export function insideEnvelope(env: [number, number][], massKg: number, arm: number): boolean {
  let inside = false;
  for (let i = 0, j = env.length - 1; i < env.length; j = i++) {
    const [mi, ai] = env[i];
    const [mj, aj] = env[j];
    const intersect = mi > massKg !== mj > massKg && arm < ((aj - ai) * (massKg - mi)) / (mj - mi + 1e-12) + ai;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Weight & balance using configured loading stations.
 * `fuelTakeoffKg` and `fuelBurnKg` are loaded at the "fuel" station; the landing point removes trip fuel.
 */
export function computeWb(cfg: WbConfig, loads: StationLoad[], fuelTakeoffKg: number, tripFuelKg: number): WbResult {
  const missing: string[] = [];
  if (cfg.emptyMassKg == null) missing.push("Empty mass");
  if (cfg.emptyArm == null) missing.push("Empty arm / CG");
  if (!cfg.stations.length) missing.push("Loading stations");
  if (cfg.envelope.length < 3) missing.push("CG envelope");
  const configured = missing.length === 0 || (missing.length === 1 && missing[0] === "CG envelope");
  const warnings: string[] = [];
  if (!configured) return { ok: false, configured: false, missing, rows: [], zeroFuel: null, takeoff: null, landing: null, warnings };

  const rows: WbResult["rows"] = [{ name: "Empty aircraft", massKg: cfg.emptyMassKg!, arm: cfg.emptyArm!, moment: cfg.emptyMassKg! * cfg.emptyArm!, overLimit: false }];
  const fuelStation = cfg.stations.find((s) => s.kind === "fuel");
  for (const st of cfg.stations) {
    if (st.kind === "fuel") continue;
    const m = loads.find((l) => l.stationId === st.id)?.massKg ?? 0;
    const over = st.maxKg != null && m > st.maxKg + 1e-6;
    if (over) warnings.push(`${st.name}: ${m.toFixed(1)} kg exceeds station limit ${st.maxKg} kg.`);
    rows.push({ name: st.name, massKg: m, arm: st.arm, moment: m * st.arm, overLimit: over });
  }
  const sum = (r: typeof rows) => r.reduce((a, x) => ({ m: a.m + x.massKg, mo: a.mo + x.moment }), { m: 0, mo: 0 });
  const mk = (label: string, m: number, mo: number): WbPoint => {
    const arm = m > 0 ? mo / m : 0;
    const macPct = cfg.lemac != null && cfg.macLength ? ((arm - cfg.lemac) / cfg.macLength) * 100 : null;
    const inEnv = cfg.envelope.length >= 3 ? insideEnvelope(cfg.envelope, m, arm) : null;
    return { label, massKg: m, arm, moment: mo, macPct, inEnvelope: inEnv };
  };
  const zf = sum(rows);
  const zeroFuel = mk("Zero fuel", zf.m, zf.mo);
  if (!fuelStation) warnings.push("No fuel station configured — fuel moment ignored.");
  const fArm = fuelStation?.arm ?? zeroFuel.arm;
  if (fuelStation?.maxKg != null && fuelTakeoffKg > fuelStation.maxKg) warnings.push(`Fuel ${fuelTakeoffKg.toFixed(0)} kg exceeds fuel station limit ${fuelStation.maxKg} kg.`);
  rows.push({ name: "Take-off fuel", massKg: fuelTakeoffKg, arm: fArm, moment: fuelTakeoffKg * fArm, overLimit: false });
  const takeoff = mk("Take-off", zf.m + fuelTakeoffKg, zf.mo + fuelTakeoffKg * fArm);
  const lf = Math.max(0, fuelTakeoffKg - tripFuelKg);
  const landing = mk("Landing", zf.m + lf, zf.mo + lf * fArm);
  for (const p of [zeroFuel, takeoff, landing]) if (p.inEnvelope === false) warnings.push(`${p.label} CG (${p.arm.toFixed(2)} ${cfg.armUnit} @ ${p.massKg.toFixed(0)} kg) is OUTSIDE the configured envelope.`);
  if (cfg.envelope.length < 3) warnings.push("No CG envelope configured — limits not checked.");
  return { ok: warnings.length === 0, configured: true, missing, rows, zeroFuel, takeoff, landing, warnings };
}
