"use client";
import type { PlanResult } from "@/lib/plan/types";
import { fmtDeg, fmtDur, fmtNum, cx } from "../ui";

/** Operational flight plan navigation log. Courses/headings shown magnetic when variation is known. */
export function Navlog({ result, magnetic = true, compact = false }: { result: PlanResult; magnetic?: boolean; compact?: boolean }) {
  const rows = result.profile.navlog;
  const pts = result.route.points;
  const varAt = (i: number) => {
    if (!magnetic) return 0;
    const a = result.magVarDep ?? 0, b = result.magVarArr ?? a;
    return a + ((b - a) * i) / Math.max(1, rows.length - 1);
  };
  const off = new Date(result.times.takeoff).getTime();
  return (
    <div className="overflow-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>Fix</th><th>Via</th><th className="text-right">Alt</th><th className="text-right">{magnetic ? "MC" : "TC"}</th><th className="text-right">{magnetic ? "MH" : "TH"}</th>
            <th className="text-right">Dist</th><th className="text-right">Rem</th><th className="text-right">Wind</th><th className="text-right">Comp</th>
            <th className="text-right">OAT/ISA</th><th className="text-right">TAS</th><th className="text-right">GS</th><th className="text-right">ETE</th><th className="text-right">ETO</th>
            <th className="text-right">Burn</th><th className="text-right">FOB</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const p = pts[i];
            const v = varAt(i);
            const fob = result.fuel.takeoffKg - r.cumFuelKg;
            const eto = new Date(off + r.cumTimeMin * 60e3);
            return (
              <tr key={i} className={cx(p?.segment === "SID" || p?.segment === "STAR" || p?.segment === "APPCH" ? "text-ink-2" : "")}>
                <td className="mono font-semibold text-ink">
                  {r.ident}
                  {p?.altConstraint && <div className="text-[10px] font-normal text-warn">{p.altConstraint}</div>}
                </td>
                <td className="mono text-[11px] text-cyan/90">{i === 0 ? "—" : p?.via || "DCT"}</td>
                <td className="mono text-right">{i === 0 || i === rows.length - 1 ? fmtNum(r.altitudeFt) : r.altitudeFt >= 18000 ? `FL${Math.round(r.altitudeFt / 100)}` : fmtNum(Math.round(r.altitudeFt / 100) * 100)}<span className="ml-1 text-[9.5px] text-ink-3">{i === 0 ? "" : r.phase}</span></td>
                <td className="mono text-right">{i === 0 ? "" : fmtDeg(r.courseTrue - v)}</td>
                <td className="mono text-right">{i === 0 ? "" : fmtDeg(r.headingTrue - v)}</td>
                <td className="mono text-right">{i === 0 ? "" : fmtNum(r.legDistNm)}</td>
                <td className="mono text-right text-ink-2">{fmtNum(result.profile.totalDistNm - r.cumDistNm)}</td>
                <td className="mono text-right">{i === 0 ? "" : `${fmtDeg(r.windFromDeg)}/${String(Math.round(r.windKt)).padStart(3, "0")}`}</td>
                <td className={cx("mono text-right", r.windComponentKt < -0.5 ? "text-bad" : r.windComponentKt > 0.5 ? "text-good" : "")}>{i === 0 ? "" : `${r.windComponentKt >= 0 ? "+" : ""}${Math.round(r.windComponentKt)}`}</td>
                <td className="mono text-right">{i === 0 ? "" : `${Math.round(r.oatC)}/${r.isaDevC >= 0 ? "+" : ""}${Math.round(r.isaDevC)}`}</td>
                <td className="mono text-right">{i === 0 ? "" : Math.round(r.tasKt)}</td>
                <td className="mono text-right">{i === 0 ? "" : Math.round(r.groundSpeedKt)}</td>
                <td className="mono text-right">{i === 0 ? "" : fmtDur(r.legTimeMin)}</td>
                <td className="mono text-right text-ink-2">{`${String(eto.getUTCHours()).padStart(2, "0")}${String(eto.getUTCMinutes()).padStart(2, "0")}`}</td>
                <td className="mono text-right">{i === 0 ? "" : fmtNum(r.legFuelKg)}</td>
                <td className={cx("mono text-right", fob < result.fuel.finalReserveKg ? "text-bad" : "")}>{fmtNum(fob)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!compact && <p className="mt-2 text-[10.5px] text-ink-3">{magnetic ? `Magnetic values use WMM2025 variation (dep ${fmtNum(result.magVarDep, 1)}°, arr ${fmtNum(result.magVarArr, 1)}°, interpolated). ` : "True courses/headings. "}Masses in kg. ETO from planned take-off {new Date(result.times.takeoff).toISOString().slice(11, 16)}Z. Profile is a simulator planning estimate.</p>}
    </div>
  );
}
