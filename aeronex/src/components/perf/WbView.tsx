"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AircraftProfile } from "@/lib/aircraft/types";
import { computeWb, type StationLoad } from "@/lib/calc/wb";
import { Panel, Notice, Field, Stat, fmtNum, cx } from "../ui";
import { ProvBadge } from "../aircraft/AircraftPage";

export function EnvelopeChart({ env, points, unit }: { env: [number, number][]; points: { label: string; m: number; arm: number; ok: boolean | null }[]; unit: string }) {
  const W = 520, H = 340, P = 46;
  const all = [...env.map(([m, a]) => ({ m, a })), ...points.map((p) => ({ m: p.m, a: p.arm }))];
  if (!all.length) return null;
  const mMin = Math.min(...all.map((p) => p.m)), mMax = Math.max(...all.map((p) => p.m));
  const aMin = Math.min(...all.map((p) => p.a)), aMax = Math.max(...all.map((p) => p.a));
  const padM = (mMax - mMin) * 0.12 || 50, padA = (aMax - aMin) * 0.15 || 1;
  const x = (a: number) => P + ((a - (aMin - padA)) / (aMax - aMin + 2 * padA)) * (W - P - 16);
  const y = (m: number) => H - P + 10 - ((m - (mMin - padM)) / (mMax - mMin + 2 * padM)) * (H - P - 10);
  const ticks = (lo: number, hi: number, n = 5) => Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
  const colors: Record<string, string> = { "Zero fuel": "#38bdf8", "Take-off": "#22d3ee", Landing: "#e879f9" };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg border border-line bg-bg-2">
      {ticks(mMin - padM, mMax + padM).map((m) => <g key={m}><line x1={P} x2={W - 16} y1={y(m)} y2={y(m)} stroke="#1c2b44" /><text x={P - 6} y={y(m) + 3} fill="#62758f" fontSize="9.5" textAnchor="end" fontFamily="monospace">{Math.round(m)}</text></g>)}
      {ticks(aMin - padA, aMax + padA).map((a) => <g key={a}><line y1={10} y2={H - P + 10} x1={x(a)} x2={x(a)} stroke="#1c2b44" /><text x={x(a)} y={H - P + 24} fill="#62758f" fontSize="9.5" textAnchor="middle" fontFamily="monospace">{a.toFixed(1)}</text></g>)}
      {env.length >= 3 && <polygon points={env.map(([m, a]) => `${x(a)},${y(m)}`).join(" ")} fill="#22d3ee14" stroke="#22d3ee" strokeWidth="1.5" />}
      {points.length >= 2 && <polyline points={points.map((p) => `${x(p.arm)},${y(p.m)}`).join(" ")} fill="none" stroke="#9db0c8" strokeDasharray="3 3" />}
      {points.map((p) => (
        <g key={p.label}>
          <circle cx={x(p.arm)} cy={y(p.m)} r={6} fill={p.ok === false ? "#f87171" : colors[p.label] ?? "#fff"} stroke="#050c18" strokeWidth="2" />
          <text x={x(p.arm) + 9} y={y(p.m) + 4} fill="#e6eef8" fontSize="10.5">{p.label}</text>
        </g>
      ))}
      <text x={W / 2} y={H - 6} fill="#9db0c8" fontSize="10" textAnchor="middle">CG arm ({unit})</text>
      <text x={12} y={H / 2} fill="#9db0c8" fontSize="10" textAnchor="middle" transform={`rotate(-90 12 ${H / 2})`}>Mass (kg)</text>
    </svg>
  );
}

export function WbView({ aircraft, planFuelTakeoff, planTrip, planPax, planCargo }: { aircraft: AircraftProfile; planFuelTakeoff?: number; planTrip?: number; planPax?: number; planCargo?: number }) {
  const cfg = aircraft.wb;
  const seats = cfg.stations.filter((s) => s.kind === "seat");
  const [loads, setLoads] = useState<Record<string, number>>({});
  const [fuel, setFuel] = useState(planFuelTakeoff ?? 0);
  const [trip, setTrip] = useState(planTrip ?? 0);
  useEffect(() => {
    // Distribute planned passengers/cargo across stations as a starting point
    const init: Record<string, number> = {};
    let pax = planPax ?? 0;
    for (const s of seats) { const cap = s.maxKg ?? (s.unitMassKg ? s.unitMassKg * 2 : 9999); const m = Math.min(cap, pax * (s.unitMassKg ?? aircraft.standardPaxMassKg)); init[s.id] = Math.round(m); pax -= m / (s.unitMassKg ?? aircraft.standardPaxMassKg); if (pax <= 0) break; }
    const cargoSt = cfg.stations.filter((s) => s.kind === "cargo" || s.kind === "baggage");
    let cargo = planCargo ?? 0;
    for (const s of cargoSt) { const m = Math.min(s.maxKg ?? cargo, cargo); init[s.id] = Math.round(m); cargo -= m; }
    setLoads(init);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aircraft.id]);
  const arr: StationLoad[] = Object.entries(loads).map(([stationId, massKg]) => ({ stationId, massKg }));
  const r = useMemo(() => computeWb(cfg, arr, fuel, trip), [cfg, arr, fuel, trip]); // eslint-disable-line react-hooks/exhaustive-deps
  const limits = aircraft.specs;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_560px]">
      <Panel title={`Loading — ${aircraft.registration || aircraft.name}`} right={<ProvBadge p={cfg.provenance} />}>
        {!r.configured ? (
          <Notice kind="warn">
            Weight & balance cannot be computed — missing: <b>{r.missing.join(", ")}</b>. {cfg.note} <Link href="/aircraft" className="text-cyan underline">Configure in Aircraft</Link> (create a profile from the template first).
          </Notice>
        ) : (
          <>
            <table className="tbl">
              <thead><tr><th>Station</th><th className="text-right">Arm ({cfg.armUnit})</th><th className="text-right">Max kg</th><th className="w-32 text-right">Load kg</th><th className="text-right">Moment</th></tr></thead>
              <tbody>
                <tr><td className="text-ink-2">Empty aircraft</td><td className="mono text-right">{cfg.emptyArm}</td><td /><td className="mono text-right">{fmtNum(cfg.emptyMassKg)}</td><td className="mono text-right">{fmtNum((cfg.emptyMassKg ?? 0) * (cfg.emptyArm ?? 0), 1)}</td></tr>
                {cfg.stations.filter((s) => s.kind !== "fuel").map((s) => {
                  const v = loads[s.id] ?? 0;
                  const over = s.maxKg != null && v > s.maxKg;
                  return (
                    <tr key={s.id}>
                      <td>{s.name}</td><td className="mono text-right">{s.arm}</td><td className="mono text-right text-ink-3">{s.maxKg ?? "—"}</td>
                      <td><input className={cx("input-mono py-1 text-right", over && "border-bad text-bad")} inputMode="decimal" value={v} onChange={(e) => setLoads({ ...loads, [s.id]: Math.max(0, Number(e.target.value) || 0) })} /></td>
                      <td className="mono text-right">{fmtNum(v * s.arm, 1)}</td>
                    </tr>
                  );
                })}
                <tr><td>Take-off fuel</td><td className="mono text-right">{cfg.stations.find((s) => s.kind === "fuel")?.arm ?? "—"}</td><td className="mono text-right text-ink-3">{cfg.stations.find((s) => s.kind === "fuel")?.maxKg ?? "—"}</td><td><input className="input-mono py-1 text-right" inputMode="decimal" value={Math.round(fuel)} onChange={(e) => setFuel(Math.max(0, Number(e.target.value) || 0))} /></td><td /></tr>
                <tr><td>Trip fuel (burn)</td><td /><td /><td><input className="input-mono py-1 text-right" inputMode="decimal" value={Math.round(trip)} onChange={(e) => setTrip(Math.max(0, Number(e.target.value) || 0))} /></td><td /></tr>
              </tbody>
            </table>
            {r.warnings.map((w) => <Notice key={w} kind="warn" className="mt-2">{w}</Notice>)}
            {r.ok && <Notice kind="ok" className="mt-2">All points inside the configured envelope and station limits.</Notice>}
          </>
        )}
      </Panel>
      {r.configured && r.zeroFuel && r.takeoff && r.landing && (
        <Panel title="CG envelope">
          <EnvelopeChart env={cfg.envelope} unit={cfg.armUnit} points={[r.zeroFuel, r.takeoff, r.landing].map((p) => ({ label: p.label, m: p.massKg, arm: p.arm, ok: p.inEnvelope }))} />
          <div className="mt-3 grid grid-cols-3 gap-3">
            {[r.zeroFuel, r.takeoff, r.landing].map((p) => (
              <Stat key={p.label} label={p.label} value={fmtNum(p.massKg)} unit="kg" tone={p.inEnvelope === false ? "bad" : undefined}
                sub={`CG ${p.arm.toFixed(2)} ${cfg.armUnit}${p.macPct != null ? ` · ${p.macPct.toFixed(1)}% MAC` : ""}`} />
            ))}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3 text-[11.5px]">
            {([["MZFW", limits.mzfwKg.value, r.zeroFuel.massKg], ["MTOW", limits.mtowKg.value, r.takeoff.massKg], ["MLW", limits.mlwKg.value, r.landing.massKg]] as const).map(([l, lim, v]) => (
              <div key={l} className={cx(lim != null && v > lim ? "text-bad" : "text-ink-2")}>{l}: {lim != null ? `${fmtNum(lim)} (${lim - v >= 0 ? "+" : ""}${fmtNum(lim - v)})` : "not set"}</div>
            ))}
          </div>
          <p className="mt-2 text-[10.5px] text-ink-3">Calculated from your configured stations and envelope. Not a certified load sheet; for simulation only.</p>
        </Panel>
      )}
    </div>
  );
}
