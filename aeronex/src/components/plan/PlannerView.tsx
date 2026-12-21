"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calculator, Save, Download, CloudDownload, ExternalLink, Trash2, FolderOpen, FilePlus2, RotateCcw, Wind } from "lucide-react";
import { api, useApi, download } from "@/lib/client";
import { defaultPlanInput, type FlightPlanInput, type PlanResult } from "@/lib/plan/types";
import type { AircraftProfile } from "@/lib/aircraft/types";
import type { UserSettings } from "@/lib/settings";
import type { PlanRecordDTO } from "@/lib/dto";
import { simbriefDispatchUrl } from "@/lib/sim/simbrief";
import { Panel, Stat, Badge, Notice, Field, Spinner, DataStamp, fmtDur, fmtNum, fmtUtc, fmtDeg, cx } from "../ui";
import { AirportField } from "./AirportField";
import { Navlog } from "./Navlog";
import { FuelTable } from "./FuelTable";
import { AeroMap } from "../map/AeroMap";
import { useActivePlan } from "../shell/ActivePlan";

interface ProcSummary { kind: string; name: string; type?: string; runways: string[]; transitions: string[]; }
interface AirportDetail { airport: { icao: string; name: string }; runways: { le_ident: string; he_ident: string; closed: number }[]; procedures: ProcSummary[]; }

const fls = Array.from({ length: 47 }, (_, i) => 30 + i * 10);

function useAirportDetail(icao: string) {
  const ok = /^[A-Z0-9]{4}$/.test(icao);
  return useApi<AirportDetail>(ok ? `/api/airports/${icao}` : null);
}

function ProcSelect({ label, procs, value, onChange, disabled }: { label: string; procs: ProcSummary[]; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <Field label={label}>
      <select className="input-mono" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        <option value="">{procs.length ? "— none —" : "— no data —"}</option>
        {procs.map((p) => <option key={p.name} value={p.name}>{p.name}{p.type ? ` (${p.type})` : ""}{p.runways.length ? ` · ${p.runways.map((r) => r.replace("RW", "")).join("/")}` : ""}</option>)}
      </select>
    </Field>
  );
}

export function PlannerView() {
  const { refresh: refreshActive, plan: active } = useActivePlan();
  const [input, setInput] = useState<FlightPlanInput>(defaultPlanInput());
  const [result, setResult] = useState<PlanResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [showPlans, setShowPlans] = useState(false);
  const ac = useApi<{ fleet: AircraftProfile[]; templates: AircraftProfile[] }>("/api/aircraft");
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const plans = useApi<{ plans: { id: string; title: string; departure: string; destination: string; departureTimeUtc: string; updatedAt: string }[] }>("/api/plans");
  const dep = useAirportDetail(input.departure);
  const arr = useAirportDetail(input.destination);
  const settings = st.data?.settings;
  const set = <K extends keyof FlightPlanInput>(k: K, v: FlightPlanInput[K]) => setInput((p) => ({ ...p, [k]: v }));

  // Load the active plan on first visit; otherwise defaults from settings
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (initialised || !settings) return;
    if (active) { setInput(active.input); setResult(active.result); setSavedId(active.id); }
    else setInput((p) => ({ ...p, aircraftId: p.aircraftId || settings.defaultAircraftId, fuelPolicy: settings.fuelPolicy }));
    setInitialised(true);
  }, [active, settings, initialised]);

  const allAircraft = useMemo(() => [...(ac.data?.fleet ?? []), ...(ac.data?.templates ?? [])], [ac.data]);
  const aircraft = allAircraft.find((a) => a.id === input.aircraftId) ?? null;
  const sids = dep.data?.procedures.filter((p) => p.kind === "SID") ?? [];
  const stars = arr.data?.procedures.filter((p) => p.kind === "STAR") ?? [];
  const apps = arr.data?.procedures.filter((p) => p.kind === "APPCH") ?? [];
  const sidSel = sids.find((s) => s.name === input.sid);
  const starSel = stars.find((s) => s.name === input.star);
  const appSel = apps.find((s) => s.name === input.approach);
  const rwys = (d: AirportDetail | null) => (d?.runways ?? []).filter((r) => !r.closed).flatMap((r) => [r.le_ident, r.he_ident]).filter(Boolean);
  const unit = settings?.massUnit ?? "kg";
  const k = unit === "lb" ? 2.2046226 : 1;

  const depDate = input.departureTimeUtc.slice(0, 10);
  const depTime = input.departureTimeUtc.slice(11, 16);
  const setDep = (d: string, t: string) => { const iso = `${d}T${t || "00:00"}:00.000Z`; if (!Number.isNaN(new Date(iso).getTime())) set("departureTimeUtc", new Date(iso).toISOString()); };

  const compute = async () => {
    setBusy("compute"); setErr(null); setMsg(null);
    try {
      const r = await api<{ result: PlanResult }>("/api/plan/compute", { json: { input } });
      setResult(r.result);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const save = async () => {
    setBusy("save"); setErr(null);
    try {
      const r = await api<{ plan: PlanRecordDTO }>("/api/plans", { json: { input: { ...input, id: savedId ?? undefined }, result, activate: true } });
      setSavedId(r.plan.id); setInput(r.plan.input); setResult(r.plan.result);
      setMsg(`Saved as “${r.plan.title}” and set as the active flight.`);
      plans.reload(); refreshActive();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const load = async (id: string) => {
    setBusy("load"); setErr(null);
    try {
      const r = await api<{ plan: PlanRecordDTO }>(`/api/plans/${id}`);
      await api(`/api/plans/${id}/activate`, { method: "POST" });
      setInput(r.plan.input); setResult(r.plan.result); setSavedId(id); setShowPlans(false); refreshActive();
      setMsg(`Loaded “${r.plan.title}”.`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this flight plan?")) return;
    await api(`/api/plans/${id}`, { method: "DELETE" });
    if (id === savedId) setSavedId(null);
    plans.reload(); refreshActive();
  };
  const newPlan = () => { setInput({ ...defaultPlanInput(), aircraftId: settings?.defaultAircraftId ?? "", fuelPolicy: settings?.fuelPolicy ?? defaultPlanInput().fuelPolicy }); setResult(null); setSavedId(null); setMsg(null); setErr(null); };
  const importSimbrief = async () => {
    setBusy("simbrief"); setErr(null); setMsg(null);
    try {
      const r = await api<{ input: FlightPlanInput; aircraftMatched: boolean; ofp: { airac: string | null; ofpId: string | null; aircraftIcao: string } }>("/api/simbrief", { json: {} });
      setInput(r.input); setSavedId(null); setResult(null);
      setMsg(`Imported SimBrief OFP ${r.ofp.ofpId ?? ""} (AIRAC ${r.ofp.airac ?? "?"}).${r.aircraftMatched ? "" : ` No profile matched ${r.ofp.aircraftIcao} — select an aircraft.`} Calculate to build the AERONEX plan.`);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const issues = result?.issues ?? [];
  const errors = issues.filter((i) => i.level === "error");

  return (
    <div className="grid gap-4 xl:grid-cols-[440px_1fr]">
      {/* ------------------------------------------------ inputs */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={newPlan}><FilePlus2 className="size-4" />New</button>
          <button className="btn" onClick={() => setShowPlans(!showPlans)}><FolderOpen className="size-4" />Saved plans ({plans.data?.plans.length ?? 0})</button>
          <button className="btn" onClick={importSimbrief} disabled={!!busy} title={settings?.simbriefUsername ? `Fetch latest OFP for ${settings.simbriefUsername}` : "Set your SimBrief username in Settings"}><CloudDownload className="size-4" />{busy === "simbrief" ? "Importing…" : "Import SimBrief"}</button>
        </div>
        {showPlans && (
          <Panel title="Saved flight plans" bodyClass="p-0">
            {plans.data?.plans.length ? (
              <ul className="max-h-72 divide-y divide-line overflow-auto">
                {plans.data.plans.map((p) => (
                  <li key={p.id} className={cx("flex items-center gap-2 px-3 py-2", p.id === savedId && "bg-cyan/5")}>
                    <button className="min-w-0 flex-1 text-left" onClick={() => load(p.id)}>
                      <div className="truncate text-[12.5px] font-medium">{p.title}</div>
                      <div className="mono text-[10.5px] text-ink-3">{p.departure}→{p.destination} · ETD {fmtUtc(p.departureTimeUtc)}</div>
                    </button>
                    <button className="btn-ghost text-bad" onClick={() => remove(p.id)} aria-label="Delete plan"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="p-4 text-[12.5px] text-ink-3">No saved plans yet.</p>}
          </Panel>
        )}

        <Panel title="Flight" right={input.externalRoute ? <Badge tone="magenta" title="Route waypoints from SimBrief">SIMBRIEF ROUTE</Badge> : null}>
          <div className="grid grid-cols-3 gap-3">
            <AirportField label="Departure" value={input.departure} onChange={(v) => set("departure", v)} placeholder="ICAO" required />
            <AirportField label="Destination" value={input.destination} onChange={(v) => set("destination", v)} placeholder="ICAO" required />
            <AirportField label="Alternate" value={input.alternate} onChange={(v) => set("alternate", v)} placeholder="ICAO" />
          </div>
          <div className="mt-1 grid grid-cols-3 gap-3">
            <Field label="Flight no."><input className="input-mono" value={input.flightNumber} onChange={(e) => set("flightNumber", e.target.value.toUpperCase())} placeholder="SAA331" /></Field>
            <Field label="Callsign"><input className="input-mono" value={input.callsign} onChange={(e) => set("callsign", e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="SAA331" /></Field>
            <Field label="Rules">
              <select className="input-mono" value={input.flightRules} onChange={(e) => set("flightRules", e.target.value as "IFR" | "VFR")}><option>IFR</option><option>VFR</option></select>
            </Field>
          </div>
          <div className="mt-3 grid grid-cols-[1fr_auto] gap-3">
            <Field label="Aircraft">
              <select className="input" value={input.aircraftId} onChange={(e) => set("aircraftId", e.target.value)}>
                <option value="">Select aircraft…</option>
                {!!ac.data?.fleet.length && <optgroup label="My fleet">{ac.data.fleet.map((a) => <option key={a.id} value={a.id}>{a.registration ? `${a.registration} — ` : ""}{a.name} ({a.icaoType})</option>)}</optgroup>}
                <optgroup label="Templates">{ac.data?.templates.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.icaoType})</option>)}</optgroup>
              </select>
            </Field>
            <Field label="Cost index"><input className="input-mono w-20" inputMode="numeric" value={input.costIndex ?? ""} onChange={(e) => set("costIndex", e.target.value === "" ? null : Math.max(0, Math.min(999, Number(e.target.value) || 0)))} /></Field>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Field label="Cruise level">
              <select className="input-mono" value={input.cruiseFl} onChange={(e) => set("cruiseFl", Number(e.target.value))}>
                {fls.map((f) => <option key={f} value={f}>FL{String(f).padStart(3, "0")}</option>)}
              </select>
            </Field>
            <Field label="Date (UTC)"><input type="date" className="input-mono" value={depDate} onChange={(e) => setDep(e.target.value, depTime)} /></Field>
            <Field label="Off-block (UTC)"><input type="time" className="input-mono" value={depTime} onChange={(e) => setDep(depDate, e.target.value)} /></Field>
          </div>
          {aircraft?.specs.maxAltitudeFt.value != null && input.cruiseFl * 100 > aircraft.specs.maxAltitudeFt.value && <Notice kind="warn" className="mt-3">FL{input.cruiseFl} exceeds the {aircraft.name} maximum altitude ({fmtNum(aircraft.specs.maxAltitudeFt.value)} ft).</Notice>}
        </Panel>

        <Panel title="Route">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Dep runway">
              <select className="input-mono" value={input.departureRunway} onChange={(e) => set("departureRunway", e.target.value)}>
                <option value="">—</option>{rwys(dep.data).map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
            <ProcSelect label="SID" procs={sids} value={input.sid} onChange={(v) => setInput((p) => ({ ...p, sid: v, sidTransition: "" }))} disabled={!sids.length} />
            <Field label="SID transition">
              <select className="input-mono" value={input.sidTransition} onChange={(e) => set("sidTransition", e.target.value)} disabled={!sidSel?.transitions.length}>
                <option value="">—</option>{sidSel?.transitions.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Route (ICAO item 15)" className="mt-3" hint="Waypoints, airways, DCT, lat/lon (2630S02815E), speed/level groups. SID/STAR names are recognised at the ends.">
            <textarea className="input-mono min-h-[78px] resize-y leading-relaxed" value={input.route} onChange={(e) => set("route", e.target.value.toUpperCase())} placeholder="e.g. DCT <FIX> <AIRWAY> <FIX> DCT" spellCheck={false} />
          </Field>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <ProcSelect label="STAR" procs={stars} value={input.star} onChange={(v) => setInput((p) => ({ ...p, star: v, starTransition: "" }))} disabled={!stars.length} />
            <Field label="STAR transition">
              <select className="input-mono" value={input.starTransition} onChange={(e) => set("starTransition", e.target.value)} disabled={!starSel?.transitions.length}>
                <option value="">—</option>{starSel?.transitions.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Arr runway">
              <select className="input-mono" value={input.arrivalRunway} onChange={(e) => set("arrivalRunway", e.target.value)}>
                <option value="">—</option>{rwys(arr.data).map((r) => <option key={r}>{r}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <ProcSelect label="Approach" procs={apps} value={input.approach} onChange={(v) => setInput((p) => ({ ...p, approach: v, approachTransition: "" }))} disabled={!apps.length} />
            <Field label="Approach transition">
              <select className="input-mono" value={input.approachTransition} onChange={(e) => set("approachTransition", e.target.value)} disabled={!appSel?.transitions.length}>
                <option value="">— (vectors)</option>{appSel?.transitions.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>
          {!sids.length && !stars.length && input.departure.length === 4 && (
            <p className="mt-3 text-[11px] text-ink-3">No SID/STAR/approach data for these airports. Import licensed AIRAC data in <Link href="/settings" className="text-cyan hover:underline">Settings → Navigation data</Link>, or import a SimBrief OFP.</p>
          )}
          {input.alternate && (
            <div className="mt-3 grid grid-cols-[1fr_120px] gap-3">
              <Field label="Alternate route"><input className="input-mono" value={input.alternateRoute} onChange={(e) => set("alternateRoute", e.target.value.toUpperCase())} placeholder="DCT (blank = direct)" /></Field>
              <Field label="Altn level">
                <select className="input-mono" value={input.alternateFl ?? ""} onChange={(e) => set("alternateFl", e.target.value ? Number(e.target.value) : null)}>
                  <option value="">Auto</option>{fls.map((f) => <option key={f} value={f}>FL{String(f).padStart(3, "0")}</option>)}
                </select>
              </Field>
            </div>
          )}
        </Panel>

        <Panel title="Load, fuel policy & winds">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Passengers"><input className="input-mono" inputMode="numeric" value={input.passengers} onChange={(e) => set("passengers", Math.max(0, Number(e.target.value) || 0))} /></Field>
            <Field label={`Cargo (${unit})`}><input className="input-mono" inputMode="numeric" value={Math.round(input.cargoKg * k)} onChange={(e) => set("cargoKg", Math.max(0, (Number(e.target.value) || 0) / k))} /></Field>
            <Field label="Taxi-out (min)"><input className="input-mono" inputMode="numeric" value={input.taxiOutMin} onChange={(e) => set("taxiOutMin", Math.max(0, Number(e.target.value) || 0))} /></Field>
            <Field label="Contingency %"><input className="input-mono" inputMode="decimal" value={input.fuelPolicy.contingencyPct} onChange={(e) => set("fuelPolicy", { ...input.fuelPolicy, contingencyPct: Math.max(0, Number(e.target.value) || 0) })} /></Field>
            <Field label={`Extra (${unit})`}><input className="input-mono" inputMode="numeric" value={Math.round(input.fuelPolicy.extraKg * k)} onChange={(e) => set("fuelPolicy", { ...input.fuelPolicy, extraKg: Math.max(0, (Number(e.target.value) || 0) / k) })} /></Field>
            <Field label={`Taxi fuel (${unit})`}><input className="input-mono" inputMode="numeric" placeholder={aircraft ? String(Math.round(aircraft.perf.taxiFuelKg * k)) : ""} value={input.fuelPolicy.taxiKg == null ? "" : Math.round(input.fuelPolicy.taxiKg * k)} onChange={(e) => set("fuelPolicy", { ...input.fuelPolicy, taxiKg: e.target.value === "" ? null : Math.max(0, (Number(e.target.value) || 0) / k) })} /></Field>
          </div>
          <div className="mt-3">
            <span className="label">Wind model</span>
            <div className="grid grid-cols-3 gap-2">
              {(["forecast", "still", "manual"] as const).map((m) => (
                <button key={m} type="button" onClick={() => set("windMode", m)} className={cx("btn justify-center", input.windMode === m && "border-cyan/60 bg-cyan/10 text-cyan")}>
                  {m === "forecast" ? <><Wind className="size-3.5" />Forecast</> : m === "still" ? "Still air" : "Manual"}
                </button>
              ))}
            </div>
            {input.windMode === "manual" && (
              <div className="mt-3 grid grid-cols-3 gap-3">
                <Field label="Wind from °T"><input className="input-mono" inputMode="numeric" value={input.manualWindFromDeg} onChange={(e) => set("manualWindFromDeg", (Number(e.target.value) || 0) % 360)} /></Field>
                <Field label="Speed kt"><input className="input-mono" inputMode="numeric" value={input.manualWindKt} onChange={(e) => set("manualWindKt", Math.max(0, Number(e.target.value) || 0))} /></Field>
                <Field label="ISA dev °C"><input className="input-mono" inputMode="numeric" value={input.manualIsaDevC} onChange={(e) => set("manualIsaDevC", Number(e.target.value) || 0)} /></Field>
              </div>
            )}
            <p className="mt-2 text-[11px] text-ink-3">{input.windMode === "forecast" ? "Open-Meteo pressure-level forecast winds & temperatures sampled along the route at ETA, interpolated to the cruise level." : input.windMode === "still" ? "No wind, ISA temperatures." : "A single average wind applied along the whole route."}</p>
          </div>
          <Field label="Remarks" className="mt-3"><input className="input" value={input.remarks} onChange={(e) => set("remarks", e.target.value)} placeholder="Optional" /></Field>
        </Panel>

        <div className="sticky bottom-3 z-10 flex flex-wrap gap-2 rounded-xl border border-line bg-bg/90 p-2 backdrop-blur">
          <button className="btn-primary flex-1 py-2" onClick={compute} disabled={!!busy || !input.departure || !input.destination || !input.aircraftId}>
            {busy === "compute" ? <Spinner label="Calculating…" /> : <><Calculator className="size-4" />Calculate</>}
          </button>
          <button className="btn py-2" onClick={save} disabled={!!busy || !input.departure || !input.destination || !input.aircraftId}><Save className="size-4" />{busy === "save" ? "Saving…" : savedId ? "Save" : "Save & activate"}</button>
          {aircraft && input.departure && input.destination && (
            <a className="btn py-2" target="_blank" rel="noreferrer" href={simbriefDispatchUrl(input, aircraft.icaoType, aircraft.registration)} title="Open SimBrief with these options pre-filled"><ExternalLink className="size-4" />SimBrief</a>
          )}
        </div>
      </div>

      {/* ------------------------------------------------ results */}
      <div className="min-w-0 space-y-4">
        {err && <Notice kind="error">{err}</Notice>}
        {msg && <Notice kind="ok">{msg}</Notice>}
        {!result ? (
          <Panel title="Operational flight plan">
            <div className="grid min-h-[300px] place-items-center text-center">
              <div>
                <RotateCcw className="mx-auto mb-3 size-8 text-ink-3" />
                <p className="text-[14px] font-medium">Enter departure, destination and aircraft, then Calculate.</p>
                <p className="mt-1 max-w-md text-[12.5px] text-ink-3">AERONEX resolves the route against its navigation database, samples forecast winds aloft, simulates climb, cruise and descent, and builds the fuel and mass plan.</p>
              </div>
            </div>
          </Panel>
        ) : (
          <>
            <Panel title={`OFP — ${input.departure} → ${input.destination}${input.alternate ? ` (ALTN ${input.alternate})` : ""}`} right={<>
              {result.navdata.airac ? <Badge tone="cyan">AIRAC {result.navdata.airac}</Badge> : <Badge tone="warn">NO AIRAC</Badge>}
              {savedId && <ExportMenu id={savedId} />}
            </>}>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 2xl:grid-cols-8">
                <Stat label="Distance" value={fmtNum(result.profile.totalDistNm)} unit="NM" sub={`GC ${fmtNum(result.route.directDistanceNm)} NM`} />
                <Stat label="Air time" value={fmtDur(result.profile.timeMin)} sub={`Block ${fmtDur(result.times.blockTimeMin)}`} />
                <Stat label="ETD / ETA" value={`${fmtUtc(result.times.offBlock, false)}`} sub={`ETA ${fmtUtc(result.times.landing, false)} · IN ${fmtUtc(result.times.onBlock, false)}`} />
                <Stat label="Cruise" value={`FL${Math.round(result.profile.effectiveCruiseAltFt / 100)}`} sub={`TOC ${fmtNum(result.profile.topOfClimbNm)} · TOD ${fmtNum(result.profile.totalDistNm - result.profile.topOfDescentNm)} NM`} tone={result.profile.effectiveCruiseAltFt < input.cruiseFl * 100 ? "warn" : undefined} />
                <Stat label="Avg TAS / GS" value={`${fmtNum(result.profile.avgTasKt)}/${fmtNum(result.profile.avgGroundSpeedKt)}`} unit="kt" />
                <Stat label="Avg wind comp" value={`${result.profile.avgWindComponentKt >= 0 ? "+" : ""}${fmtNum(result.profile.avgWindComponentKt)}`} unit="kt" tone={result.profile.avgWindComponentKt < -5 ? "bad" : result.profile.avgWindComponentKt > 5 ? "good" : undefined} sub={result.profile.avgWindComponentKt < 0 ? "Headwind" : "Tailwind"} />
                <Stat label="ISA dev / Max XW" value={`${result.profile.avgIsaDevC >= 0 ? "+" : ""}${fmtNum(result.profile.avgIsaDevC)}°`} sub={`Max crosswind ${fmtNum(result.profile.maxCrosswindKt)} kt`} />
                <Stat label="Block fuel" value={fmtNum(result.fuel.blockKg * k)} unit={unit} tone="cyan" sub={`Trip ${fmtNum(result.fuel.tripKg * k)} · Dest ${fmtNum(result.fuel.remainingAtDestKg * k)}`} />
              </div>
              <div className="mt-4 rounded-lg border border-line bg-bg-2 px-3 py-2">
                <div className="label">Route</div>
                <div className="mono break-words text-[12.5px] leading-relaxed text-ink">{input.departure}{input.departureRunway ? `/${input.departureRunway}` : ""} {result.route.routeString || "DCT"} {input.destination}{input.arrivalRunway ? `/${input.arrivalRunway}` : ""}</div>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                <DataStamp source={result.wind.source} time={result.wind.validTime} label="Valid" stale={result.wind.stale} />
                <DataStamp source={`Nav: ${result.navdata.source}`} time={result.computedAt} label="Computed" />
              </div>
            </Panel>

            {(issues.length > 0 || result.warnings.length > 0) && (
              <Panel title={`Validation (${errors.length} error${errors.length === 1 ? "" : "s"}, ${issues.length - errors.length + result.warnings.length} other)`}>
                <ul className="space-y-1.5">
                  {errors.map((i, n) => <li key={"e" + n}><Notice kind="error">{i.token && <span className="mono mr-1.5 font-semibold">{i.token}</span>}{i.message}</Notice></li>)}
                  {result.warnings.map((w, n) => <li key={"w" + n}><Notice kind="warn">{w}</Notice></li>)}
                  {issues.filter((i) => i.level === "warning").map((i, n) => <li key={"iw" + n}><Notice kind="warn">{i.token && <span className="mono mr-1.5 font-semibold">{i.token}</span>}{i.message}</Notice></li>)}
                  {issues.filter((i) => i.level === "info").map((i, n) => <li key={"ii" + n}><Notice kind="info">{i.message}</Notice></li>)}
                </ul>
              </Panel>
            )}

            <div className="grid gap-4 2xl:grid-cols-[1fr_380px]">
              <Panel title="Route map" bodyClass="p-0 overflow-hidden rounded-b-xl">
                <AeroMap className="h-[380px] w-full" route={result.route.points} alternate={result.alternate?.route.points} fitKey={result.computedAt} basemap={settings?.mapBasemap} />
              </Panel>
              <Panel title="Fuel plan">
                <FuelTable result={result} unit={unit} />
              </Panel>
            </div>

            <Panel title="Navigation log" right={<span className="text-[11px] text-ink-3">{result.route.points.length} points</span>} bodyClass="p-0">
              <div className="max-h-[560px] overflow-auto p-2"><Navlog result={result} magnetic={settings?.showMagnetic ?? true} /></div>
            </Panel>

            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Masses">
                {result.mass.oewKg == null ? <Notice kind="warn">Operating empty weight not configured for this aircraft — set it in Aircraft.</Notice> : (
                  <table className="tbl">
                    <thead><tr><th></th><th className="text-right">Planned</th><th className="text-right">Limit</th><th className="text-right">Margin</th></tr></thead>
                    <tbody>
                      {([["OEW", result.mass.oewKg, null, null], ["Payload", result.mass.payloadKg, null, null], ["ZFW", result.mass.zfwKg, result.mass.limits.mzfw, result.mass.margins.zfw], ["TOW", result.mass.towKg, result.mass.limits.mtow, result.mass.margins.tow], ["LW", result.mass.lwKg, result.mass.limits.mlw, result.mass.margins.lw]] as [string, number | null, number | null, number | null][]).map(([l, v, lim, m]) => (
                        <tr key={l}><td className="font-medium">{l}</td><td className="mono text-right">{fmtNum((v ?? 0) * k)}</td><td className="mono text-right text-ink-2">{lim != null ? fmtNum(lim * k) : "—"}</td><td className={cx("mono text-right", m != null && m < 0 ? "text-bad" : "text-good")}>{m != null ? fmtNum(m * k) : ""}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="mt-2 text-[10.5px] text-ink-3">Generic planning masses ({unit}). Not a certified load sheet — see Performance → Weight & balance.</p>
              </Panel>
              <Panel title="Profile & alternate">
                <dl className="kv">
                  <dt>Climb</dt><dd>{fmtNum(result.profile.phases.CLB.distNm)} NM · {fmtDur(result.profile.phases.CLB.timeMin)} · {fmtNum(result.profile.phases.CLB.fuelKg * k)} {unit}</dd>
                  <dt>Cruise</dt><dd>{fmtNum(result.profile.phases.CRZ.distNm)} NM · {fmtDur(result.profile.phases.CRZ.timeMin)} · {fmtNum(result.profile.phases.CRZ.fuelKg * k)} {unit}</dd>
                  <dt>Descent</dt><dd>{fmtNum(result.profile.phases.DES.distNm)} NM · {fmtDur(result.profile.phases.DES.timeMin)} · {fmtNum(result.profile.phases.DES.fuelKg * k)} {unit}</dd>
                  <dt>Mag var dep/arr</dt><dd>{fmtNum(result.magVarDep, 1)}° / {fmtNum(result.magVarArr, 1)}°</dd>
                  {result.alternate && <>
                    <dt>Alternate {input.alternate}</dt><dd>{fmtNum(result.alternate.profile.totalDistNm)} NM · FL{result.alternate.cruiseFl} · {fmtDur(result.alternate.profile.timeMin)}</dd>
                    <dt>Alternate route</dt><dd className="truncate">{result.alternate.route.routeString || "DCT"}</dd>
                  </>}
                  <dt>Initial track</dt><dd>{fmtDeg(result.profile.navlog[1]?.courseTrue)}°T</dd>
                </dl>
              </Panel>
            </div>
            {!savedId && <Notice kind="info">Save the plan to activate it for the briefing, tracking, map and exports (MSFS .PLN, X-Plane .FMS, ICAO FPL, JSON).</Notice>}
          </>
        )}
      </div>
    </div>
  );
}

export function ExportMenu({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const items = [["pln", "MSFS 2020/2024 (.pln)"], ["fms", "X-Plane 11/12 (.fms)"], ["fpl", "ICAO FPL message"], ["txt", "Route string (.txt)"], ["json", "AERONEX JSON"]];
  return (
    <div className="relative">
      <button className="btn py-1" onClick={() => setOpen(!open)}><Download className="size-3.5" />Export</button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-56 overflow-hidden rounded-lg border border-line-2 bg-panel-2 shadow-2xl" onMouseLeave={() => setOpen(false)}>
          {items.map(([f, l]) => <button key={f} className="block w-full px-3 py-2 text-left text-[12.5px] hover:bg-cyan/10" onClick={() => { download(`/api/plans/${id}/export?format=${f}`); setOpen(false); }}>{l}</button>)}
        </div>
      )}
    </div>
  );
}
