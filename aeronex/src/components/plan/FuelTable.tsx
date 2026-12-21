"use client";
import type { PlanResult } from "@/lib/plan/types";
import { fmtDur, fmtNum, cx } from "../ui";

export function FuelTable({ result, unit = "kg" }: { result: PlanResult; unit?: "kg" | "lb" }) {
  const f = result.fuel;
  const k = unit === "lb" ? 2.2046226 : 1;
  const ff = result.profile.timeMin > 0 ? f.tripKg / result.profile.timeMin : 0;
  const hold = (kg: number) => (ff > 0 ? fmtDur(kg / ff) : "—");
  const rows: [string, number, string, boolean?][] = [
    ["Taxi", f.taxiKg, ""],
    ["Trip", f.tripKg, fmtDur(result.profile.timeMin)],
    ["Contingency", f.contingencyKg, hold(f.contingencyKg)],
    ["Alternate", f.alternateKg, result.alternate ? fmtDur(result.alternate.profile.timeMin) : "—"],
    [`Final reserve (${f.finalReserveMinutes} min)`, f.finalReserveKg, fmtDur(f.finalReserveMinutes)],
    ["Additional", f.additionalKg, ""],
    ["Minimum take-off fuel", f.minimumTakeoffKg, "", true],
    ["Extra (discretionary)", f.extraKg, hold(f.extraKg)],
    ["Take-off fuel", f.takeoffKg, "", true],
    ["BLOCK FUEL", f.blockKg, "", true],
  ];
  return (
    <div>
      <table className="tbl">
        <thead><tr><th>Fuel</th><th className="text-right">{unit.toUpperCase()}</th><th className="text-right">Time</th></tr></thead>
        <tbody>
          {rows.map(([l, v, t, strong]) => (
            <tr key={l} className={cx(strong && "font-semibold", l === "BLOCK FUEL" && "text-cyan")}>
              <td>{l}</td><td className="mono text-right">{fmtNum(v * k)}</td><td className="mono text-right text-ink-2">{t}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="kv mt-3">
        <dt>Est. fuel at destination</dt><dd>{fmtNum(f.remainingAtDestKg * k)} {unit}</dd>
        <dt>Endurance from take-off</dt><dd>{fmtDur(f.enduranceMin)}</dd>
        <dt>Average trip burn</dt><dd>{fmtNum(ff * 60 * k)} {unit}/h</dd>
        <dt>Tank capacity</dt><dd>{f.capacityKg != null ? `${fmtNum(f.capacityKg * k)} ${unit}` : "not configured"}</dd>
      </dl>
    </div>
  );
}
