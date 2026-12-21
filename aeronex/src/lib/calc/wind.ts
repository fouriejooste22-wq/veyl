import { DEG, RAD, norm360 } from "./geo";

export interface WindTriangle {
  /** Heading to steer (true) */
  headingTrue: number;
  /** Wind correction angle, degrees (+ = right) */
  wcaDeg: number;
  /** Ground speed, kt */
  groundSpeedKt: number;
  /** Along-track wind component, kt (+ = tailwind, − = headwind) */
  alongTrackKt: number;
  /** Cross-track component, kt (+ = wind from the right, − = from the left) */
  crossTrackKt: number;
}

/**
 * Solve the wind triangle.
 * @param courseTrue desired true track, degrees
 * @param tasKt true airspeed
 * @param windFromTrue direction the wind blows FROM (true), degrees
 * @param windKt wind speed
 */
export function windTriangle(courseTrue: number, tasKt: number, windFromTrue: number, windKt: number): WindTriangle {
  const rel = (windFromTrue - courseTrue) * DEG;
  const cross = windKt * Math.sin(rel); // + from right
  const along = -windKt * Math.cos(rel); // + tailwind
  if (tasKt <= 0) return { headingTrue: courseTrue, wcaDeg: 0, groundSpeedKt: Math.max(0, along), alongTrackKt: along, crossTrackKt: cross };
  const ratio = Math.max(-1, Math.min(1, cross / tasKt));
  const wca = Math.asin(ratio) * RAD;
  const gs = tasKt * Math.cos(wca * DEG) + along;
  return { headingTrue: norm360(courseTrue + wca), wcaDeg: wca, groundSpeedKt: Math.max(0, gs), alongTrackKt: along, crossTrackKt: cross };
}

/** Runway wind components. Headwind + / tailwind −; crosswind + from right. */
export function runwayWindComponents(runwayHeadingMag: number, windFromMag: number, windKt: number) {
  const rel = (windFromMag - runwayHeadingMag) * DEG;
  return { headwindKt: windKt * Math.cos(rel), crosswindKt: windKt * Math.sin(rel) };
}

/** Convert wind (from-direction, speed) to u/v vector components (toward east / north). */
export function windToUV(fromDeg: number, speed: number) {
  const r = fromDeg * DEG;
  return { u: -speed * Math.sin(r), v: -speed * Math.cos(r) };
}

export function uvToWind(u: number, v: number) {
  const speed = Math.hypot(u, v);
  const from = norm360(Math.atan2(-u, -v) * RAD);
  return { fromDeg: speed < 1e-9 ? 0 : from, speed };
}
