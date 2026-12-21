"use client";
import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useActivePlan } from "../shell/ActivePlan";
import { useApi } from "@/lib/client";
import { Panel, Tabs, Notice, Empty, DataStamp, Spinner, fmtNum, fmtDeg, cx } from "../ui";
import { StationWeather } from "./StationWeather";
import { RouteWinds } from "./RouteWinds";
import { Hazards } from "./Hazards";
import { AeroMap, DEFAULT_LAYERS, type MapLayers, type MapStatus } from "../map/AeroMap";
import { altitudeForPressure, isaTempC } from "@/lib/calc/atmosphere";
import { FLIGHT_LEVELS } from "./RouteWinds";

type Tab = "stations" | "route" | "hazards" | "map" | "profile";

export function WeatherCentre() {
  const { plan, aircraft } = useActivePlan();
  const [tab, setTab] = useState<Tab>("stations");
  const planIds = plan ? [plan.input.departure, plan.input.destination, plan.input.alternate].filter(Boolean) : [];
  const [q, setQ] = useState("");
  const [ids, setIds] = useState<string[] | null>(null);
  const shown = ids ?? planIds;
  return (
    <div className="space-y-4">
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "stations", label: "METAR / TAF" }, { id: "route", label: "Winds aloft — route" }, { id: "hazards", label: "SIGMET · PIREP" }, { id: "map", label: "Weather map" }, { id: "profile", label: "Vertical profile" }]} />
      {tab === "stations" && (
        <Panel title="Station weather" right={
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setIds(q.toUpperCase().split(/[\s,]+/).filter((s) => /^[A-Z0-9]{3,4}$/.test(s)).slice(0, 12)); }}>
            <input className="input-mono w-64" placeholder="ICAO codes, e.g. FAOR FACT EGLL" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn"><Search className="size-4" />Get</button>
          </form>
        }>
          {shown.length ? (
            <div className="grid gap-4 2xl:grid-cols-2">
              {shown.map((id) => (
                <StationWeather key={id} ids={[id]} labels={plan && !ids ? { [plan.input.departure]: "DEP", [plan.input.destination]: "DEST", [plan.input.alternate]: "ALTN" } : undefined} />
              ))}
            </div>
          ) : <Empty title="Enter station identifiers">Search METAR/TAF by ICAO code, or activate a flight plan to see departure, destination and alternate automatically.</Empty>}
        </Panel>
      )}
      {tab === "route" && (
        <Panel title="Winds & temperatures aloft along the active route">
          {plan?.result ? <RouteWinds result={plan.result} aircraft={aircraft} initialFl={plan.input.cruiseFl} /> : <Empty title="No computed active flight">Calculate and save a plan in the <Link className="text-cyan" href="/planner">Flight Planner</Link> to see route winds.</Empty>}
        </Panel>
      )}
      {tab === "hazards" && <Panel title="Hazards"><Hazards route={plan?.result?.route.points} onlyNearRoute={!!plan?.result} /></Panel>}
      {tab === "map" && <WeatherMap />}
      {tab === "profile" && <VerticalProfile defaultIcao={plan?.input.departure ?? ""} />}
    </div>
  );
}

function WeatherMap() {
  const { plan } = useActivePlan();
  const [layers, setLayers] = useState<MapLayers>({ ...DEFAULT_LAYERS, navaids: false, sigmets: true, winds: true, radar: false });
  const [fl, setFl] = useState(plan?.input.cruiseFl && FLIGHT_LEVELS.includes(plan.input.cruiseFl) ? plan.input.cruiseFl : 350);
  const [status, setStatus] = useState<MapStatus | null>(null);
  const toggle = (k: keyof MapLayers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  return (
    <Panel title="Weather map" bodyClass="p-0" right={
      <div className="flex flex-wrap items-center gap-1.5">
        {(["winds", "sigmets", "radar", "airports"] as const).map((k) => <button key={k} onClick={() => toggle(k)} className={cx("chip cursor-pointer px-2 py-1", layers[k] ? "border-cyan/60 bg-cyan/15 text-cyan" : "border-line-2 text-ink-3")}>{k === "winds" ? "Winds aloft" : k === "sigmets" ? "SIGMET" : k === "radar" ? "Radar" : "Airports"}</button>)}
        <select className="input-mono w-24 py-1" value={fl} onChange={(e) => setFl(Number(e.target.value))}>{FLIGHT_LEVELS.map((f) => <option key={f} value={f}>FL{String(f).padStart(3, "0")}</option>)}</select>
      </div>
    }>
      <AeroMap className="h-[640px] w-full" layers={layers} windFl={fl} route={plan?.result?.route.points} alternate={plan?.result?.alternate?.route.points} fitKey={plan?.id} onStatus={setStatus} />
      <div className="space-y-1 border-t border-line px-4 py-2">
        {status?.loading && <Spinner label="Loading layers…" />}
        {status?.errors.map((e) => <Notice key={e} kind="warn">{e}</Notice>)}
        {status?.stamps.map((s) => <DataStamp key={s.label} source={`${s.label}: ${s.source}`} time={s.time} label="Valid" />)}
        <p className="text-[10.5px] text-ink-3">Wind arrows point downwind, coloured by speed (≥ 80 kt amber/red ≈ jet stream). Radar coverage depends on RainViewer sources.</p>
      </div>
    </Panel>
  );
}

function VerticalProfile({ defaultIcao }: { defaultIcao: string }) {
  const [icao, setIcao] = useState(defaultIcao);
  const [sel, setSel] = useState(defaultIcao);
  const apt = useApi<{ airport: { lat: number; lon: number; name: string; elev_ft: number } }>(/^[A-Z0-9]{4}$/.test(sel) ? `/api/airports/${sel}` : null);
  const a = apt.data?.airport;
  const prof = useApi<{ validTime: string; levels: { level: number; speedKt: number; fromDeg: number; tempC: number }[]; source: string; fetchedAt: string; stale: boolean }>(a ? `/api/weather/profile?lat=${a.lat}&lon=${a.lon}` : null);
  return (
    <Panel title="Vertical wind & temperature profile" right={
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSel(icao.toUpperCase()); }}>
        <input className="input-mono w-28" value={icao} onChange={(e) => setIcao(e.target.value.toUpperCase())} placeholder="ICAO" />
        <button className="btn">Show</button>
      </form>
    }>
      {!sel && <Empty title="Enter an airport ICAO code" />}
      {apt.error && <Notice kind="error">{apt.error}</Notice>}
      {prof.loading && <Spinner label="Loading profile…" />}
      {prof.error && <Notice kind="error">Profile unavailable: {prof.error}</Notice>}
      {prof.data && a && (
        <>
          <div className="mb-2 text-[12.5px] text-ink-2">{sel} — {a.name} (elev {fmtNum(a.elev_ft)} ft) · forecast valid <span className="mono">{prof.data.validTime.replace("T", " ").slice(0, 16)}Z</span></div>
          <table className="tbl">
            <thead><tr><th>Level</th><th className="text-right">Press. alt</th><th className="text-right">Wind</th><th className="text-right">Temp</th><th className="text-right">ISA dev</th><th>Strength</th></tr></thead>
            <tbody>
              {[...prof.data.levels].reverse().map((l) => {
                const alt = altitudeForPressure(l.level);
                if (alt < (a.elev_ft ?? 0)) return null;
                const dev = l.tempC - isaTempC(alt);
                return (
                  <tr key={l.level}>
                    <td className="mono">{l.level} hPa</td>
                    <td className="mono text-right">{alt >= 18000 ? `FL${Math.round(alt / 100)}` : `${fmtNum(Math.round(alt / 100) * 100)} ft`}</td>
                    <td className="mono text-right">{fmtDeg(l.fromDeg)}/{fmtNum(l.speedKt)} kt</td>
                    <td className="mono text-right">{fmtNum(l.tempC)} °C</td>
                    <td className="mono text-right">{dev >= 0 ? "+" : ""}{fmtNum(dev)}</td>
                    <td><div className="h-2 rounded bg-cyan/70" style={{ width: `${Math.min(100, l.speedKt / 1.6)}%`, background: l.speedKt >= 80 ? "#fbbf24" : undefined }} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="mt-2"><DataStamp source={prof.data.source} time={prof.data.fetchedAt} stale={prof.data.stale} /></div>
        </>
      )}
    </Panel>
  );
}
