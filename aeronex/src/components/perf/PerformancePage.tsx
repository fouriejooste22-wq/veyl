"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useActivePlan } from "../shell/ActivePlan";
import { useApi } from "@/lib/client";
import type { AircraftProfile } from "@/lib/aircraft/types";
import type { UserSettings } from "@/lib/settings";
import type { Metar } from "@/lib/weather/types";
import { pressureAltitude, densityAltitude, isaTempC } from "@/lib/calc/atmosphere";
import { Panel, Tabs, Empty, Stat, Notice, fmtNum, fmtDur, DataStamp } from "../ui";
import { FuelTable } from "../plan/FuelTable";
import { WbView } from "./WbView";
import { Calculators } from "./Calculators";

type Tab = "fuel" | "wb" | "conditions" | "calc";

export function PerformancePage() {
  const [tab, setTab] = useState<Tab>("fuel");
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "fuel", label: "Fuel planning" }, { id: "wb", label: "Weight & balance" }, { id: "conditions", label: "Departure / arrival conditions" }, { id: "calc", label: "Calculators" }]} />
      {tab === "fuel" && <FuelTab />}
      {tab === "wb" && <WbTab />}
      {tab === "conditions" && <ConditionsTab />}
      {tab === "calc" && <Calculators />}
    </div>
  );
}

function FuelTab() {
  const { plan } = useActivePlan();
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const unit = st.data?.settings.massUnit ?? "kg";
  const r = plan?.result;
  if (!r) return <Panel title="Fuel planning"><Empty title="No computed active flight">Calculate and save a plan in the <Link href="/planner" className="text-cyan">Flight Planner</Link>.</Empty></Panel>;
  const f = r.fuel, k = unit === "lb" ? 2.2046226 : 1;
  const parts = [["Taxi", f.taxiKg, "#64748b"], ["Trip", f.tripKg, "#22d3ee"], ["Contingency", f.contingencyKg, "#38bdf8"], ["Alternate", f.alternateKg, "#a78bfa"], ["Final reserve", f.finalReserveKg, "#fbbf24"], ["Additional", f.additionalKg, "#fb923c"], ["Extra", f.extraKg, "#34d399"]] as [string, number, string][];
  const total = f.blockKg;
  // FOB along route
  const nl = r.profile.navlog;
  const W = 760, H = 200, P = 36;
  const x = (d: number) => P + ((W - P - 10) * d) / Math.max(1, r.profile.totalDistNm);
  const y = (kg: number) => H - 24 - ((H - 40) * kg) / Math.max(1, f.takeoffKg);
  return (
    <div className="grid gap-4 xl:grid-cols-[420px_1fr]">
      <Panel title={`Fuel plan — ${plan!.input.departure}→${plan!.input.destination}`}><FuelTable result={r} unit={unit} /></Panel>
      <div className="space-y-4">
        <Panel title="Block fuel composition">
          <div className="flex h-8 overflow-hidden rounded-md border border-line">
            {parts.filter(([, v]) => v > 0).map(([l, v, c]) => <div key={l} title={`${l}: ${fmtNum(v * k)} ${unit}`} style={{ width: `${(v / total) * 100}%`, background: c }} className="grid place-items-center text-[10px] font-semibold text-black/70">{v / total > 0.08 ? l : ""}</div>)}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[11.5px]">{parts.filter(([, v]) => v > 0).map(([l, v, c]) => <span key={l} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: c }} />{l} <span className="mono text-ink-2">{fmtNum(v * k)}</span></span>)}</div>
        </Panel>
        <Panel title="Fuel on board along the route">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg border border-line bg-bg-2">
            <line x1={P} x2={W - 10} y1={y(f.finalReserveKg)} y2={y(f.finalReserveKg)} stroke="#fbbf24" strokeDasharray="4 4" />
            <text x={W - 12} y={y(f.finalReserveKg) - 4} fill="#fbbf24" fontSize="10" textAnchor="end">Final reserve</text>
            <line x1={P} x2={W - 10} y1={y(f.finalReserveKg + f.alternateKg)} y2={y(f.finalReserveKg + f.alternateKg)} stroke="#a78bfa" strokeDasharray="4 4" />
            <text x={W - 12} y={y(f.finalReserveKg + f.alternateKg) - 4} fill="#a78bfa" fontSize="10" textAnchor="end">Reserve + alternate</text>
            <polyline points={nl.map((n) => `${x(n.cumDistNm)},${y(f.takeoffKg - n.cumFuelKg)}`).join(" ")} fill="none" stroke="#22d3ee" strokeWidth="2.2" />
            {nl.map((n, i) => (i === 0 || i === nl.length - 1 || i % Math.ceil(nl.length / 8) === 0) && <text key={i} x={x(n.cumDistNm)} y={H - 8} fill="#62758f" fontSize="9" textAnchor="middle" fontFamily="monospace">{n.ident}</text>)}
            <text x={P - 4} y={y(f.takeoffKg) + 4} fill="#62758f" fontSize="9" textAnchor="end" fontFamily="monospace">{fmtNum(f.takeoffKg * k)}</text>
            <text x={P - 4} y={y(0)} fill="#62758f" fontSize="9" textAnchor="end" fontFamily="monospace">0</text>
          </svg>
        </Panel>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Panel><Stat label="Trip burn rate" value={fmtNum((f.tripKg / Math.max(1, r.profile.timeMin)) * 60 * k)} unit={`${unit}/h`} /></Panel>
          <Panel><Stat label="Fuel at destination" value={fmtNum(f.remainingAtDestKg * k)} unit={unit} tone="cyan" /></Panel>
          <Panel><Stat label="Endurance" value={fmtDur(f.enduranceMin)} sub="from take-off at average burn" /></Panel>
          <Panel><Stat label="Per 100 NM" value={fmtNum((f.tripKg / Math.max(1, r.profile.totalDistNm)) * 100 * k)} unit={unit} /></Panel>
        </div>
        {f.warnings.map((w) => <Notice key={w} kind="warn">{w}</Notice>)}
      </div>
    </div>
  );
}

function WbTab() {
  const { plan, aircraft: planAc } = useActivePlan();
  const ac = useApi<{ fleet: AircraftProfile[]; templates: AircraftProfile[] }>("/api/aircraft");
  const [id, setId] = useState<string>("");
  const all = useMemo(() => [...(ac.data?.fleet ?? []), ...(ac.data?.templates ?? [])], [ac.data]);
  const sel = all.find((a) => a.id === (id || planAc?.id)) ?? planAc ?? null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="label mb-0">Aircraft</span>
        <select className="input w-80" value={sel?.id ?? ""} onChange={(e) => setId(e.target.value)}>
          <option value="">Select…</option>
          {!!ac.data?.fleet.length && <optgroup label="My fleet">{ac.data.fleet.map((a) => <option key={a.id} value={a.id}>{a.registration ? `${a.registration} — ` : ""}{a.name}</option>)}</optgroup>}
          <optgroup label="Templates">{ac.data?.templates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
        </select>
        {plan?.result && sel?.id === planAc?.id && <span className="text-[11.5px] text-ink-3">Fuel and payload from the active plan.</span>}
      </div>
      {sel ? <WbView key={sel.id} aircraft={sel} planFuelTakeoff={sel.id === planAc?.id ? plan?.result?.fuel.takeoffKg : undefined} planTrip={sel.id === planAc?.id ? plan?.result?.fuel.tripKg : undefined} planPax={sel.id === planAc?.id ? plan?.input.passengers : undefined} planCargo={sel.id === planAc?.id ? plan?.input.cargoKg : undefined} /> : <Empty title="Select an aircraft" />}
    </div>
  );
}

function ConditionsTab() {
  const { plan } = useActivePlan();
  const ids = plan ? [plan.input.departure, plan.input.destination] : [];
  const m = useApi<{ metars: Metar[]; source: string; fetchedAt: string; stale: boolean }>(ids.length ? `/api/weather/metar?ids=${ids.join(",")}` : null);
  const a0 = useApi<{ airport: { elev_ft: number; name: string } }>(ids[0] ? `/api/airports/${ids[0]}` : null);
  const a1 = useApi<{ airport: { elev_ft: number; name: string } }>(ids[1] ? `/api/airports/${ids[1]}` : null);
  if (!plan) return <Panel title="Conditions"><Empty title="No active flight">Activate a plan to see departure and arrival conditions.</Empty></Panel>;
  return (
    <div className="space-y-4">
      {m.error && <Notice kind="error">METAR unavailable: {m.error}. Pressure/density altitude need a live QNH and temperature — nothing is assumed.</Notice>}
      <div className="grid gap-4 lg:grid-cols-2">
        {ids.map((icao, i) => {
          const metar = m.data?.metars.find((x) => x.station === icao);
          const elev = (i === 0 ? a0 : a1).data?.airport.elev_ft;
          const pa = metar?.qnhHpa != null && elev != null ? pressureAltitude(elev, metar.qnhHpa) : null;
          const da = pa != null && metar?.tempC != null ? densityAltitude(pa, metar.tempC) : null;
          return (
            <Panel key={icao} title={`${i === 0 ? "Departure" : "Arrival"} — ${icao}`} right={<Link href={`/airports/${icao}`} className="text-[11.5px] text-cyan">Runways & wind components →</Link>}>
              {!metar ? <p className="text-[12.5px] text-ink-3">{m.loading ? "Loading…" : "No METAR available."}</p> : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <Stat label="Elevation" value={fmtNum(elev)} unit="ft" />
                  <Stat label="QNH" value={fmtNum(metar.qnhHpa)} unit="hPa" />
                  <Stat label="OAT / ISA dev" value={`${metar.tempC}°`} sub={pa != null && metar.tempC != null ? `ISA${metar.tempC - isaTempC(pa) >= 0 ? "+" : ""}${fmtNum(metar.tempC - isaTempC(pa))}` : undefined} />
                  <Stat label="Pressure alt." value={fmtNum(pa)} unit="ft" />
                  <Stat label="Density alt." value={fmtNum(da)} unit="ft" tone={da != null && elev != null && da - elev > 3000 ? "warn" : undefined} sub={da != null && elev != null ? `${da - elev >= 0 ? "+" : ""}${fmtNum(da - elev)} ft vs elev` : undefined} />
                  <Stat label="Wind" value={metar.windKt === 0 ? "CALM" : `${metar.windDir === "VRB" ? "VRB" : String(metar.windDir ?? "").padStart(3, "0")}/${metar.windKt}${metar.gustKt ? "G" + metar.gustKt : ""}`} />
                  <Stat label="Visibility" value={metar.visibilityM != null ? (metar.visibilityM >= 9999 ? "≥10 km" : fmtNum(metar.visibilityM)) : "—"} unit={metar.visibilityM != null && metar.visibilityM < 9999 ? "m" : undefined} />
                  <Stat label="Ceiling" value={metar.ceilingFt != null ? fmtNum(metar.ceilingFt) : "None"} unit={metar.ceilingFt != null ? "ft" : undefined} />
                </div>
              )}
              {metar && <div className="mt-3"><DataStamp source={m.data!.source} time={metar.observed} label="Observed" /></div>}
            </Panel>
          );
        })}
      </div>
      <Notice kind="info">Take-off and landing distances, V-speeds and flex/assumed temperatures depend on certified aircraft data that AERONEX does not have. Use your simulator aircraft's EFB/FMS performance tools for those.</Notice>
    </div>
  );
}
