/**
 * International Standard Atmosphere (ICAO Doc 7488) and airspeed conversions.
 * Valid for the troposphere and lower stratosphere (to 65,617 ft / 20 km).
 */
export const ISA_SL_TEMP_C = 15;
export const ISA_SL_PRESS_HPA = 1013.25;
export const TROPOPAUSE_FT = 36089;
const LAPSE_C_PER_FT = 0.0019812;
const A0_KT = 661.4786; // speed of sound at ISA sea level, knots

/** ISA temperature (°C) at a pressure altitude (ft). */
export function isaTempC(altFt: number): number {
  return altFt <= TROPOPAUSE_FT ? ISA_SL_TEMP_C - LAPSE_C_PER_FT * altFt : -56.5;
}

/** Static pressure (hPa) at a pressure altitude (ft). */
export function pressureAtAltitude(altFt: number): number {
  if (altFt <= TROPOPAUSE_FT) return ISA_SL_PRESS_HPA * Math.pow(1 - 6.8755856e-6 * altFt, 5.2558797);
  return 226.32 * Math.exp(-(altFt - TROPOPAUSE_FT) / 20805.8);
}

/** Pressure altitude (ft) for a static pressure (hPa). Inverse of pressureAtAltitude. */
export function altitudeForPressure(hPa: number): number {
  if (hPa >= 226.32) return (1 - Math.pow(hPa / ISA_SL_PRESS_HPA, 1 / 5.2558797)) / 6.8755856e-6;
  return TROPOPAUSE_FT - 20805.8 * Math.log(hPa / 226.32);
}

/** Pressure altitude from field elevation and QNH. */
export function pressureAltitude(elevationFt: number, qnhHpa: number): number {
  return elevationFt + (ISA_SL_PRESS_HPA - qnhHpa) * 27; // ~27 ft/hPa near sea level
}

/** Density altitude (ft) — standard approximation. */
export function densityAltitude(pressureAltFt: number, oatC: number): number {
  return pressureAltFt + 118.8 * (oatC - isaTempC(pressureAltFt));
}

/** Local speed of sound (kt) for an outside air temperature (°C). */
export function speedOfSoundKt(oatC: number): number {
  return A0_KT * Math.sqrt((oatC + 273.15) / 288.15);
}

/** True airspeed (kt) for a Mach number and OAT. */
export function machToTas(mach: number, oatC: number): number {
  return mach * speedOfSoundKt(oatC);
}

export function tasToMach(tasKt: number, oatC: number): number {
  return tasKt / speedOfSoundKt(oatC);
}

/** Compressible CAS → TAS conversion (kt). */
export function casToTas(casKt: number, altFt: number, oatC: number): number {
  const p0 = ISA_SL_PRESS_HPA, p = pressureAtAltitude(altFt);
  const qc = p0 * (Math.pow(1 + 0.2 * (casKt / A0_KT) ** 2, 3.5) - 1);
  const mach = Math.sqrt(5 * (Math.pow(qc / p + 1, 2 / 7) - 1));
  return machToTas(mach, oatC);
}

export function tasToCas(tasKt: number, altFt: number, oatC: number): number {
  const mach = tasToMach(tasKt, oatC);
  const p = pressureAtAltitude(altFt);
  const qc = p * (Math.pow(1 + 0.2 * mach * mach, 3.5) - 1);
  return A0_KT * Math.sqrt(5 * (Math.pow(qc / ISA_SL_PRESS_HPA + 1, 2 / 7) - 1));
}

/** Flight level (hundreds of ft) → feet. */
export const flToFt = (fl: number) => fl * 100;
export const ftToM = (ft: number) => ft * 0.3048;
export const mToFt = (m: number) => m / 0.3048;
export const kgToLb = (kg: number) => kg * 2.2046226;
export const lbToKg = (lb: number) => lb / 2.2046226;
export const kmhToKt = (k: number) => k / 1.852;
