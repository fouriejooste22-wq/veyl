import { isaTempC, pressureAtAltitude } from "../calc/atmosphere";
import { uvToWind, windToUV } from "../calc/wind";

/** Pressure levels offered by Open-Meteo's forecast API (hPa). */
export const PRESSURE_LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500, 400, 300, 250, 200, 150, 100, 70, 50];

/** The two levels bracketing the pressure at a flight altitude, with ln-p interpolation weight toward `lower` (higher pressure). */
export function bracketLevels(altFt: number): { upper: number; lower: number; w: number } {
  const p = pressureAtAltitude(altFt);
  for (let i = 0; i < PRESSURE_LEVELS.length - 1; i++) {
    const hi = PRESSURE_LEVELS[i], lo = PRESSURE_LEVELS[i + 1];
    if (p <= hi && p >= lo) {
      const w = (Math.log(p) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
      return { upper: lo, lower: hi, w };
    }
  }
  if (p > PRESSURE_LEVELS[0]) return { upper: PRESSURE_LEVELS[0], lower: PRESSURE_LEVELS[0], w: 1 };
  const last = PRESSURE_LEVELS[PRESSURE_LEVELS.length - 1];
  return { upper: last, lower: last, w: 0 };
}

export interface LevelSample { level: number; speedKt: number; fromDeg: number; tempC: number; }

/** Interpolate wind (as vectors) and temperature between two pressure-level samples. */
export function interpolateLevels(altFt: number, lower: LevelSample, upper: LevelSample, w: number) {
  const a = windToUV(lower.fromDeg, lower.speedKt), b = windToUV(upper.fromDeg, upper.speedKt);
  const u = a.u * w + b.u * (1 - w), v = a.v * w + b.v * (1 - w);
  const wind = uvToWind(u, v);
  const tempC = lower.tempC * w + upper.tempC * (1 - w);
  return { fromDeg: wind.fromDeg, speedKt: wind.speed, tempC, isaDevC: tempC - isaTempC(altFt) };
}

/** Index of the hourly time closest to `when`. */
export function nearestHourIndex(times: string[], when: Date): number {
  let best = 0, bestD = Infinity;
  times.forEach((t, i) => {
    const d = Math.abs(new Date(t.endsWith("Z") ? t : t + "Z").getTime() - when.getTime());
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
