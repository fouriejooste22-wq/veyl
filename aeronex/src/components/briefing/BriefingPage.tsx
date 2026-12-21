"use client";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { Printer, FileDown, FileText, Braces, Plane } from "lucide-react";
import { useActivePlan } from "../shell/ActivePlan";
import { useApi, download } from "@/lib/client";
import type { Metar, Taf, Sigmet } from "@/lib/weather/types";
import type { UserSettings } from "@/lib/settings";
import { distanceNm, formatLatLon } from "@/lib/calc/geo";
import { buildOfpText, downloadOfpPdf, operationalWarnings, type BriefingData, type AirportBrief } from "@/lib/briefing";
import type { NotamResp } from "../notam/NotamList";
import { Empty, Notice, Spinner, fmtDur, fmtNum, fmtUtc, fmtDeg } from "../ui";

interface AptResp { airport: { icao: string; name: string; elev_ft: number | null; lat: number; lon: number }; runways: { le_ident: string; he_ident: string; length_ft: number | null; surface: string; closed: number }[]; frequencies: { type: string; mhz: number }[] }

function useApt(icao: string | undefined) { return useApi<AptResp>(icao ? `/api/airports/${icao}` : null); }

export function BriefingPage() {
  const { plan, aircraft, loading } = useActivePlan();
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const ids = plan ? [plan.input.departure, plan.input.destination, plan.input.alternate].filter(Boolean) : [];
  const q = ids.join(",");
  const met = useApi<{ metars: Metar[]; fetchedAt: string; source: string }>(q ? `/api/weather/metar?ids=${q}` : null);
  const taf = useApi<{ tafs: Taf[]; fetchedAt: string; source: string }>(q ? `/api/weather/taf?ids=${q}` : null);
  const sig = useApi<{ sigmets: Sigmet[]; fetchedAt: string }>(plan?.result ? "/api/weather/sigmets" : null);
  const not = useApi<NotamResp>(q ? `/api/notams?icao=${q}` : null);
  const dA = useApt(plan?.input.departure), aA = useApt(plan?.input.destination), lA = useApt(plan?.input.alternate || undefined);
  const [view, setView] = useState<"doc" | "text">("doc");

  const data: BriefingData | null = useMemo(() => {
    if (!plan?.result) return null;
    const apt = (r: AptResp | null): AirportBrief | null => r ? { icao: r.airport.icao, name: r.airport.name, elevFt: r.airport.elev_ft, lat: r.airport.lat, lon: r.airport.lon, runways: r.runways.filter((x) => !x.closed).map((x) => ({ ident: `${x.le_ident}/${x.he_ident}`, lengthFt: x.length_ft, surface: x.surface })), frequencies: r.frequencies } : null;
    const route = plan.result.route.points;
    const near = (sig.data?.sigmets ?? []).filter((s) => s.coords.some(([lon, lat]) => route.some((p) => distanceNm(p, { lat, lon }) < 150)));
    return {
      generatedAt: new Date().toISOString(), input: plan.input, result: plan.result, aircraft,
      airports: { [plan.input.departure]: apt(dA.data), [plan.input.destination]: apt(aA.data), ...(plan.input.alternate ? { [plan.input.alternate]: apt(lA.data) } : {}) },
      metars: Object.fromEntries(ids.map((i) => [i, met.data?.metars.find((m) => m.station === i) ?? null])),
      tafs: Object.fromEntries(ids.map((i) => [i, taf.data?.tafs.find((m) => m.station === i) ?? null])),
      wxStatus: { metar: met.error ? "unavailable" : "ok", taf: taf.error ? "unavailable" : "ok", sigmet: sig.error ? "unavailable" : "ok" },
      sigmets: near,
      notams: Object.fromEntries(ids.map((i) => { const r = not.data?.results.find((x) => x.icao === i); return [i, r ? { status: r.status, reason: r.reason, notams: r.notams } : { status: "unavailable" as const, reason: not.error ?? "Not loaded", notams: [] }]; })),
      unit: st.data?.settings.massUnit ?? "kg",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, aircraft, met.data, met.error, taf.data, taf.error, sig.data, sig.error, not.data, not.error, dA.data, aA.data, lA.data, st.data]);

  const loadingAny = met.loading || taf.loading || not.loading || sig.loading;
  if (loading) return <Spinner label="Loading active flight…" />;
  if (!plan) return <Empty icon={<FileText className="size-8" />} title="No active flight">Save a plan in the <Link href="/planner" className="text-cyan">Flight Planner</Link> to generate a briefing.</Empty>;
  if (!plan.result || !data) return <Notice kind="warn">The active plan has not been calculated. Open the <Link href="/planner" className="text-cyan underline">planner</Link>, calculate and save.</Notice>;
  const base = `${plan.input.departure}${plan.input.destination}-${plan.input.departureTimeUtc.slice(0, 10)}`;
  const lines = buildOfpText(data);
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-line bg-bg-2 p-0.5">
          {(["doc", "text"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`rounded-md px-3 py-1 text-[12px] ${view === v ? "bg-panel-2 text-cyan" : "text-ink-3"}`}>{v === "doc" ? "Dispatch document" : "Text OFP"}</button>)}
        </div>
        {loadingAny && <Spinner label="Gathering weather & NOTAMs…" />}
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn" onClick={() => window.print()}><Printer className="size-4" />Print</button>
          <button className="btn-primary" onClick={() => downloadOfpPdf(buildOfpText({ ...data, generatedAt: new Date().toISOString() }), `${base}-OFP.pdf`)} disabled={loadingAny}><FileDown className="size-4" />PDF</button>
          <button className="btn" onClick={() => { const b = new Blob([lines.join("\n")], { type: "text/plain" }); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `${base}-OFP.txt`; a.click(); URL.revokeObjectURL(u); }}><FileText className="size-4" />TXT</button>
          <button className="btn" onClick={() => { const b = new Blob([JSON.stringify({ format: "aeronex-briefing/1", ...data, warnings: operationalWarnings(data) }, null, 2)], { type: "application/json" }); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `${base}-briefing.json`; a.click(); URL.revokeObjectURL(u); }}><Braces className="size-4" />JSON</button>
          <button className="btn" onClick={() => download(`/api/plans/${plan.id}/export?format=pln`)}><Plane className="size-4" />MSFS .PLN</button>
          <button className="btn" onClick={() => download(`/api/plans/${plan.id}/export?format=fms`)}>X-Plane .FMS</button>
        </div>
      </div>
      {view === "text" ? (
        <pre className="print-sheet mono mx-auto max-w-[820px] overflow-auto rounded-xl border border-line bg-[#f7f5ef] p-8 text-[11.5px] leading-[1.45] text-[#111]">{lines.join("\n")}</pre>
      ) : <DispatchDoc d={data} />}
    </div>
  );
}

function Sec({ n, title, children }: { n: number | string; title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid border-t border-[#c9c5b8] py-3">
      <h3 className="mb-1.5 flex items-baseline gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1d3557]"><span className="mono text-[#7a7a7a]">{String(n).padStart(2, "0")}</span>{title}</h3>
      <div className="text-[12px] text-[#1b1b1b]">{children}</div>
    </section>
  );
}
const KV = ({ items }: { items: [string, React.ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 sm:grid-cols-[auto_1fr_auto_1fr]">{items.map(([k, v]) => <Fragment key={k}><dt className="text-[#6b6b6b]">{k}</dt><dd className="mono">{v}</dd></Fragment>)}</dl>
);

function DispatchDoc({ d }: { d: BriefingData }) {
  const { input: p, result: r, aircraft: ac } = d;
  const k = d.unit === "lb" ? 2.2046226 : 1;
  const u = d.unit;
  const warns = operationalWarnings(d);
  const roles: [string, string][] = [["Departure", p.departure], ["Destination", p.destination], ...(p.alternate ? [["Alternate", p.alternate] as [string, string]] : [])];
  const wx = (icao: string) => (
    <div className="mb-2">
      <div className="mono text-[11.5px]"><b>METAR</b> {d.wxStatus.metar === "unavailable" ? <i>unavailable</i> : d.metars[icao]?.raw ?? <i>no current METAR</i>}</div>
      <div className="mono mt-0.5 whitespace-pre-wrap text-[11.5px]"><b>TAF</b> {d.wxStatus.taf === "unavailable" ? <i>unavailable</i> : d.tafs[icao]?.raw.replace(/\s+(BECMG|TEMPO|FM\d{6}|PROB\d{2})/g, "\n      $1") ?? <i>no TAF issued</i>}</div>
      {d.metars[icao] && <div className="mt-0.5 text-[10.5px] text-[#6b6b6b]">Observed {fmtUtc(d.metars[icao]!.observed)} · {d.metars[icao]!.flightCategory ?? ""} · Source NOAA AWC</div>}
    </div>
  );
  const aptInfo = (icao: string) => {
    const a = d.airports[icao];
    if (!a) return <i>Airport data unavailable</i>;
    return <div><b>{a.icao}</b> {a.name} · elev {fmtNum(a.elevFt)} ft · {formatLatLon(a)}<div className="text-[11px] text-[#444]">RWY {a.runways.map((x) => `${x.ident} (${fmtNum(x.lengthFt)} ft ${x.surface})`).join(" · ") || "—"}</div><div className="text-[11px] text-[#444]">{a.frequencies.slice(0, 8).map((f) => `${f.type} ${f.mhz?.toFixed(3)}`).join(" · ")}</div></div>;
  };
  return (
    <article className="print-sheet mx-auto max-w-[900px] rounded-xl bg-[#f7f5ef] px-8 py-7 text-[#111] shadow-2xl">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#1d3557] pb-3">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-[#1d3557]">AERONEX · Flight Dispatch Briefing</div>
          <div className="mono mt-1 text-[26px] font-bold leading-none">{p.departure} <span className="text-[#888]">→</span> {p.destination}</div>
          <div className="mono mt-1 text-[12px] text-[#444]">{p.callsign || p.flightNumber || "—"} · {ac?.icaoType} {ac?.registration} · FL{p.cruiseFl} · {p.flightRules}</div>
        </div>
        <div className="mono text-right text-[11px] text-[#444]">
          <div>Date {p.departureTimeUtc.slice(0, 10)}</div><div>ETD {fmtUtc(r.times.offBlock, false)} · ETA {fmtUtc(r.times.landing, false)}</div><div>Generated {fmtUtc(d.generatedAt)}</div><div>AIRAC {r.navdata.airac ?? "none"}</div>
        </div>
      </header>
      <Sec n={1} title="Flight identification"><KV items={[["Callsign", p.callsign || "—"], ["Flight no.", p.flightNumber || "—"], ["Rules", p.flightRules], ["Cost index", p.costIndex ?? "—"], ["Off-block", fmtUtc(r.times.offBlock)], ["On-block", fmtUtc(r.times.onBlock)]]} /></Sec>
      <Sec n={2} title="Departure airport">{aptInfo(p.departure)}</Sec>
      <Sec n={3} title="Destination airport">{aptInfo(p.destination)}</Sec>
      <Sec n={4} title="Alternate airport">{p.alternate ? <>{aptInfo(p.alternate)}{r.alternate && <div className="mono mt-1 text-[11px]">{r.alternate.route.routeString || "DCT"} · FL{r.alternate.cruiseFl} · {fmtNum(r.alternate.profile.totalDistNm)} NM · {fmtDur(r.alternate.profile.timeMin)}</div>}</> : <i>No alternate planned.</i>}</Sec>
      <Sec n={5} title="Aircraft information">{ac ? <KV items={[["Type", `${ac.name} (${ac.icaoType})`], ["Registration", ac.registration || "—"], ["Engines", `${ac.engines}× ${ac.engineType}`], ["Wake", ac.wakeCategory], ["MTOW", ac.specs.mtowKg.value != null ? `${fmtNum(ac.specs.mtowKg.value * k)} ${u}` : "not set"], ["Max alt", ac.specs.maxAltitudeFt.value != null ? `${fmtNum(ac.specs.maxAltitudeFt.value)} ft` : "not set"], ["Equipment", ac.equipment], ["Cruise", ac.perf.cruiseMach ? `M${ac.perf.cruiseMach}` : `${ac.perf.cruiseTasKt} KTAS`]]} /> : <i>Aircraft profile not found.</i>}</Sec>
      <Sec n={6} title="Planned route"><div className="mono break-words text-[12px]">{p.departure}{p.departureRunway ? `/${p.departureRunway}` : ""} {r.route.routeString || "DCT"} {p.destination}{p.arrivalRunway ? `/${p.arrivalRunway}` : ""}</div><div className="mt-1 text-[10.5px] text-[#6b6b6b]">Navigation data: {r.navdata.source}</div></Sec>
      <Sec n={7} title="Route waypoints">
        <table className="w-full text-[11px]"><thead><tr className="text-left text-[#6b6b6b]"><th>Fix</th><th>Type</th><th>Via</th><th>Position</th><th className="text-right">Alt</th><th className="text-right">MC</th><th className="text-right">Dist</th><th className="text-right">ETE</th><th className="text-right">FOB</th></tr></thead>
          <tbody>{r.profile.navlog.map((n, i) => { const pt = r.route.points[i]; const v = (r.magVarDep ?? 0) + (((r.magVarArr ?? r.magVarDep ?? 0) - (r.magVarDep ?? 0)) * i) / Math.max(1, r.profile.navlog.length - 1); return <tr key={i} className="mono border-t border-[#e2ded2]"><td className="font-bold">{n.ident}</td><td>{pt?.kind}</td><td>{i ? pt?.via : ""}</td><td>{formatLatLon(n)}</td><td className="text-right">{n.altitudeFt >= 18000 ? `FL${Math.round(n.altitudeFt / 100)}` : fmtNum(n.altitudeFt)}</td><td className="text-right">{i ? fmtDeg(n.courseTrue - v) : ""}</td><td className="text-right">{i ? fmtNum(n.legDistNm) : ""}</td><td className="text-right">{i ? fmtDur(n.legTimeMin) : ""}</td><td className="text-right">{fmtNum((r.fuel.takeoffKg - n.cumFuelKg) * k)}</td></tr>; })}</tbody></table>
      </Sec>
      <Sec n={8} title="SID">{p.sid ? `${p.sid}${p.sidTransition ? " transition " + p.sidTransition : ""}${p.departureRunway ? " · RWY " + p.departureRunway : ""}` : <i>None selected (expect ATC clearance / radar vectors).</i>}</Sec>
      <Sec n={9} title="STAR">{p.star ? `${p.star}${p.starTransition ? " transition " + p.starTransition : ""}` : <i>None selected.</i>}</Sec>
      <Sec n={10} title="Approach">{p.approach ? `${p.approach}${p.approachTransition ? " via " + p.approachTransition : ""}${p.arrivalRunway ? " · RWY " + p.arrivalRunway : ""}` : <i>None selected.</i>}</Sec>
      <Sec n={11} title="Cruise altitude">FL{p.cruiseFl}{r.profile.effectiveCruiseAltFt < p.cruiseFl * 100 ? ` (profile capped at ${fmtNum(r.profile.effectiveCruiseAltFt)} ft)` : ""} · TOC {fmtNum(r.profile.topOfClimbNm)} NM after departure · TOD {fmtNum(r.profile.totalDistNm - r.profile.topOfDescentNm)} NM before destination</Sec>
      <Sec n={12} title="Flight distance">{fmtNum(r.profile.totalDistNm)} NM ground distance · great circle {fmtNum(r.route.directDistanceNm)} NM</Sec>
      <Sec n={13} title="Estimated flight time">Air time {fmtDur(r.profile.timeMin)} · block {fmtDur(r.times.blockTimeMin)} · climb {fmtDur(r.profile.phases.CLB.timeMin)} / cruise {fmtDur(r.profile.phases.CRZ.timeMin)} / descent {fmtDur(r.profile.phases.DES.timeMin)}</Sec>
      <Sec n={14} title={`Fuel calculations (${u})`}>
        <table className="mono w-full max-w-md text-[11.5px]"><tbody>
          {([["Taxi", r.fuel.taxiKg], ["Trip", r.fuel.tripKg], [`Contingency ${p.fuelPolicy.contingencyPct}%`, r.fuel.contingencyKg], ["Alternate", r.fuel.alternateKg], [`Final reserve ${r.fuel.finalReserveMinutes} min`, r.fuel.finalReserveKg], ["Additional", r.fuel.additionalKg], ["Extra", r.fuel.extraKg], ["Take-off fuel", r.fuel.takeoffKg], ["BLOCK", r.fuel.blockKg], ["Est. at destination", r.fuel.remainingAtDestKg]] as [string, number][]).map(([l, v]) => <tr key={l} className={l === "BLOCK" ? "font-bold" : ""}><td>{l}</td><td className="text-right">{fmtNum(v * k)}</td></tr>)}
        </tbody></table>
        {r.mass.zfwKg != null && <div className="mono mt-1 text-[11px]">ZFW {fmtNum(r.mass.zfwKg * k)} · TOW {fmtNum(r.mass.towKg! * k)} · LW {fmtNum(r.mass.lwKg! * k)} {u}</div>}
      </Sec>
      {roles.map(([role, icao], i) => <Sec key={icao} n={15 + i} title={`${role} weather — ${icao}`}>{wx(icao)}</Sec>)}
      {!p.alternate && <Sec n={17} title="Alternate weather"><i>No alternate.</i></Sec>}
      <Sec n={18} title="En-route weather">
        {d.wxStatus.sigmet === "unavailable" ? <i>SIGMET information unavailable.</i> : d.sigmets.length === 0 ? "No active SIGMET/AIRMET within 150 NM of the route (AWC feed)." : (
          <ul className="space-y-1">{d.sigmets.map((s) => <li key={s.id} className="mono text-[11px]"><b>{s.hazard}</b> {s.fir} {fmtUtc(s.validFrom)}–{fmtUtc(s.validTo)} {s.baseFt != null ? `FL${Math.round(s.baseFt / 100)}` : "SFC"}–{s.topFt != null ? `FL${Math.round(s.topFt / 100)}` : "?"}</li>)}</ul>
        )}
      </Sec>
      <Sec n={19} title="Wind information">Average wind component {r.profile.avgWindComponentKt >= 0 ? "tailwind" : "headwind"} {fmtNum(Math.abs(r.profile.avgWindComponentKt))} kt · max crosswind {fmtNum(r.profile.maxCrosswindKt)} kt · avg TAS {fmtNum(r.profile.avgTasKt)} / GS {fmtNum(r.profile.avgGroundSpeedKt)} kt<div className="text-[10.5px] text-[#6b6b6b]">{r.wind.source}{r.wind.validTime ? ` · valid ${fmtUtc(r.wind.validTime)}` : ""}</div></Sec>
      <Sec n={20} title="Temperature information">Average ISA deviation at cruise {r.profile.avgIsaDevC >= 0 ? "+" : ""}{fmtNum(r.profile.avgIsaDevC)} °C · cruise OAT {fmtNum(Math.min(...r.profile.navlog.filter((n) => n.phase === "CRZ").map((n) => n.oatC)))} to {fmtNum(Math.max(...r.profile.navlog.filter((n) => n.phase === "CRZ").map((n) => n.oatC)))} °C{d.metars[p.departure]?.tempC != null && ` · ${p.departure} surface ${d.metars[p.departure]!.tempC} °C`}{d.metars[p.destination]?.tempC != null && ` · ${p.destination} surface ${d.metars[p.destination]!.tempC} °C`}</Sec>
      <Sec n={21} title="Airport information">{roles.map(([role, icao]) => <div key={icao} className="mb-1"><b>{role}:</b> {d.airports[icao] ? `${d.airports[icao]!.name}, elevation ${fmtNum(d.airports[icao]!.elevFt)} ft, ${d.airports[icao]!.runways.length} runway(s)` : "unavailable"}</div>)}<div className="text-[10.5px] text-[#6b6b6b]">OurAirports community data — not an official AIP.</div></Sec>
      <Sec n={22} title="NOTAM information">
        {Object.entries(d.notams).map(([icao, n]) => (
          <div key={icao} className="mb-2"><b className="mono">{icao}</b>: {n.status === "unavailable" ? <span className="text-[#b3261e]">NOTAM information unavailable — not the same as “no NOTAMs”. {n.reason}</span> : n.notams.length === 0 ? "Provider returned no NOTAMs." : `${n.notams.length} NOTAM(s)`}
            {n.notams.slice(0, 20).map((x) => <div key={x.id} className="mono ml-3 text-[11px]">{x.severity === "critical" ? "⚠ " : ""}{x.id} {x.text}</div>)}
          </div>
        ))}
      </Sec>
      <Sec n={23} title="Operational warnings">{warns.length ? <ul className="list-disc space-y-0.5 pl-5">{warns.map((w) => <li key={w}>{w}</li>)}</ul> : "Nil."}</Sec>
      <Sec n={24} title="Route summary">{p.departure} → {p.destination} · {fmtNum(r.profile.totalDistNm)} NM · {fmtDur(r.profile.timeMin)} · FL{p.cruiseFl} · block {fmtNum(r.fuel.blockKg * k)} {u} · {r.route.points.length} waypoints · alternate {p.alternate || "none"}</Sec>
      <footer className="mt-3 border-t-2 border-[#1d3557] pt-2 text-[10px] text-[#6b6b6b]">Prepared with AERONEX for flight simulation (Microsoft Flight Simulator 2024). Not approved for real-world flight planning, dispatch or navigation. Performance and fuel figures are simulator planning estimates.</footer>
    </article>
  );
}
