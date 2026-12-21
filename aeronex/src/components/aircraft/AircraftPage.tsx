"use client";
import { useMemo, useState } from "react";
import { Plus, Copy, Trash2, Save, X, Star } from "lucide-react";
import { api, useApi } from "@/lib/client";
import type { AircraftProfile, Provenance, LoadingStation, SpecValue } from "@/lib/aircraft/types";
import { FUEL_DENSITY_KG_PER_L } from "@/lib/aircraft/types";
import type { UserSettings } from "@/lib/settings";
import { Panel, Badge, Notice, Field, Spinner, fmtNum, cx, Empty } from "../ui";

export function ProvBadge({ p }: { p: Provenance }) {
  const map: Record<Provenance, [string, "good" | "warn" | "cyan" | "muted"]> = { published: ["PUBLISHED REF", "good"], estimate: ["SIM ESTIMATE", "warn"], user: ["USER", "cyan"], unset: ["NOT SET", "muted"] };
  const [l, t] = map[p];
  return <Badge tone={t} title={p === "published" ? "From manufacturer public documentation — variant dependent, verify" : p === "estimate" ? "AERONEX planning estimate, not certified data" : p === "user" ? "Entered by you" : "Not configured"}>{l}</Badge>;
}

const blankCustom = (): AircraftProfile => ({
  id: "", name: "", category: "Custom", icaoType: "", manufacturer: "", engineType: "Turbofan", engines: 2, fuelType: "JETA1", wakeCategory: "M", equipment: "S/C", registration: "",
  specs: { mtowKg: { value: null, provenance: "unset" }, mlwKg: { value: null, provenance: "unset" }, mzfwKg: { value: null, provenance: "unset" }, fuelCapacityL: { value: null, provenance: "unset" }, maxAltitudeFt: { value: null, provenance: "unset" }, sourceNote: "User-defined aircraft." },
  perf: { cruiseMach: 0.78, cruiseTasKt: null, climbTasKt: 360, climbRateFpm: 2000, climbFuelFlowKgH: 3000, cruiseFuelFlowKgH: 2400, descentTasKt: 380, descentRateFpm: 2200, descentFuelFlowKgH: 800, holdingFuelFlowKgH: 2000, taxiFuelKg: 200, ffPerTonneKgH: 0, referenceMassKg: null },
  operatingEmptyKg: null, operatingEmptyProvenance: "unset", maxPassengers: null, standardPaxMassKg: 84, standardBagMassKg: 13,
  wb: { armUnit: "m", emptyMassKg: null, emptyArm: null, stations: [], envelope: [], lemac: null, macLength: null, provenance: "unset" }, notes: [], custom: true,
});

export function AircraftPage() {
  const r = useApi<{ fleet: AircraftProfile[]; templates: AircraftProfile[] }>("/api/aircraft");
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const [edit, setEdit] = useState<AircraftProfile | null>(null);
  const [filter, setFilter] = useState<"all" | "Airbus" | "Boeing" | "General aviation">("all");
  const [msg, setMsg] = useState<string | null>(null);
  const defaultId = st.data?.settings.defaultAircraftId;
  const templates = (r.data?.templates ?? []).filter((t) => filter === "all" || t.category === filter);
  const makeFromTemplate = (t: AircraftProfile) => setEdit({ ...JSON.parse(JSON.stringify(t)), id: "", templateId: t.id.replace("tpl:", ""), registration: "" });
  const setDefault = async (id: string) => { await api("/api/settings", { json: { settings: { defaultAircraftId: id } } }); st.reload(); };
  const remove = async (id: string) => { if (!confirm("Delete this aircraft profile?")) return; await api(`/api/aircraft?id=${id}`, { method: "DELETE" }); r.reload(); };
  if (edit) return <AircraftEditor ac={edit} onCancel={() => setEdit(null)} onSaved={(a) => { setEdit(null); r.reload(); setMsg(`Saved ${a.registration || a.name}.`); }} />;
  return (
    <div className="space-y-4">
      {msg && <Notice kind="ok">{msg}</Notice>}
      <Notice kind="info">Templates carry <b>published reference</b> limits (one common variant — verify) and <b>simulator planning estimates</b> for fuel flow and speeds. Create your own profile from a template to set registration, OEW, tuned fuel flows and loading stations. Nothing here is certified performance data.</Notice>
      <Panel title={`My fleet (${r.data?.fleet.length ?? 0})`} right={<button className="btn-primary" onClick={() => setEdit(blankCustom())}><Plus className="size-4" />Custom aircraft</button>}>
        {r.loading && <Spinner />}
        {r.data && (r.data.fleet.length ? (
          <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
            {r.data.fleet.map((a) => <AircraftCard key={a.id} a={a} isDefault={a.id === defaultId} onEdit={() => setEdit(a)} onDelete={() => remove(a.id)} onDefault={() => setDefault(a.id)} />)}
          </div>
        ) : <Empty title="No aircraft in your fleet yet">Use a template below (“Create profile”) or define a custom aircraft.</Empty>)}
      </Panel>
      <Panel title="Aircraft templates" right={
        <div className="flex gap-1">{(["all", "Airbus", "Boeing", "General aviation"] as const).map((f) => <button key={f} onClick={() => setFilter(f)} className={cx("chip cursor-pointer", filter === f ? "border-cyan/60 text-cyan" : "border-line text-ink-3")}>{f === "all" ? "All" : f}</button>)}</div>
      }>
        <div className="overflow-auto">
          <table className="tbl">
            <thead><tr><th>Type</th><th>ICAO</th><th>Engines</th><th className="text-right">MTOW kg</th><th className="text-right">MLW kg</th><th className="text-right">MZFW kg</th><th className="text-right">Fuel L</th><th className="text-right">Max alt ft</th><th className="text-right">Cruise</th><th className="text-right">Cruise FF</th><th></th></tr></thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td className="font-medium">{t.name}{t.id === defaultId && <Star className="ml-1 inline size-3 text-warn" />}</td>
                  <td className="mono">{t.icaoType}</td>
                  <td className="text-ink-2">{t.engines}× {t.engineType}</td>
                  {(["mtowKg", "mlwKg", "mzfwKg", "fuelCapacityL", "maxAltitudeFt"] as const).map((k) => <td key={k} className={cx("mono text-right", t.specs[k].value == null && "text-ink-3")}>{t.specs[k].value != null ? fmtNum(t.specs[k].value) : "not set"}</td>)}
                  <td className="mono text-right">{t.perf.cruiseMach ? `M${t.perf.cruiseMach.toFixed(3).replace(/^0/, "")}` : `${t.perf.cruiseTasKt} kt`}</td>
                  <td className="mono text-right text-warn" title="Simulator estimate">{fmtNum(t.perf.cruiseFuelFlowKgH)} kg/h</td>
                  <td className="whitespace-nowrap text-right">
                    <button className="btn-ghost" onClick={() => makeFromTemplate(t)}><Copy className="size-3.5" />Create profile</button>
                    {t.id !== defaultId && <button className="btn-ghost" onClick={() => setDefault(t.id)} title="Use as default aircraft"><Star className="size-3.5" /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10.5px] text-ink-3">Published reference = manufacturer public documents, single representative variant. Fuel flows are AERONEX simulator estimates — tune them to your MSFS aircraft.</p>
      </Panel>
    </div>
  );
}

function AircraftCard({ a, isDefault, onEdit, onDelete, onDefault }: { a: AircraftProfile; isDefault: boolean; onEdit: () => void; onDelete: () => void; onDefault: () => void }) {
  const wbOk = a.wb.emptyMassKg != null && a.wb.stations.length > 0;
  return (
    <div className="rounded-lg border border-line bg-bg-2/60 p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0">
          <div className="mono text-[15px] font-bold text-cyan">{a.registration || "— no reg —"}</div>
          <div className="truncate text-[12.5px]">{a.name} <span className="mono text-ink-3">{a.icaoType}</span></div>
        </div>
        {isDefault && <Badge tone="warn">DEFAULT</Badge>}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11.5px]">
        <div><div className="text-ink-3">OEW</div><div className="mono">{a.operatingEmptyKg != null ? fmtNum(a.operatingEmptyKg) : "—"}</div></div>
        <div><div className="text-ink-3">Cruise FF</div><div className="mono">{fmtNum(a.perf.cruiseFuelFlowKgH)}</div></div>
        <div><div className="text-ink-3">W&B</div><div className={wbOk ? "text-good" : "text-warn"}>{wbOk ? "Configured" : "Not set"}</div></div>
      </div>
      <div className="mt-3 flex gap-1">
        <button className="btn" onClick={onEdit}>Edit</button>
        {!isDefault && <button className="btn-ghost" onClick={onDefault}><Star className="size-3.5" />Default</button>}
        <button className="btn-ghost ml-auto text-bad" onClick={onDelete} aria-label="Delete"><Trash2 className="size-4" /></button>
      </div>
    </div>
  );
}

function NumIn({ v, on, step, placeholder }: { v: number | null; on: (n: number | null) => void; step?: number; placeholder?: string }) {
  return <input className="input-mono" inputMode="decimal" step={step} placeholder={placeholder} value={v ?? ""} onChange={(e) => on(e.target.value === "" ? null : Number(e.target.value))} />;
}

function AircraftEditor({ ac, onCancel, onSaved }: { ac: AircraftProfile; onCancel: () => void; onSaved: (a: AircraftProfile) => void }) {
  const [a, setA] = useState<AircraftProfile>(ac);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AircraftProfile>(k: K, v: AircraftProfile[K]) => setA((p) => ({ ...p, [k]: v }));
  const setPerf = (k: keyof AircraftProfile["perf"], v: number | null) => setA((p) => ({ ...p, perf: { ...p.perf, [k]: v } }));
  const setSpec = (k: "mtowKg" | "mlwKg" | "mzfwKg" | "fuelCapacityL" | "maxAltitudeFt", v: number | null) => setA((p) => ({ ...p, specs: { ...p.specs, [k]: { value: v, provenance: v == null ? "unset" : v === ac.specs[k].value ? ac.specs[k].provenance : "user" } as SpecValue } }));
  const setWb = (patch: Partial<AircraftProfile["wb"]>) => setA((p) => ({ ...p, wb: { ...p.wb, ...patch, provenance: "user" } }));
  const fuelKg = useMemo(() => (a.specs.fuelCapacityL.value != null ? a.specs.fuelCapacityL.value * FUEL_DENSITY_KG_PER_L[a.fuelType] : null), [a]);
  const save = async () => {
    setBusy(true); setErr(null);
    try { const r = await api<{ aircraft: AircraftProfile }>("/api/aircraft", { json: { aircraft: a } }); onSaved(r.aircraft); } catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  const st = a.wb.stations;
  const updStation = (i: number, patch: Partial<LoadingStation>) => setWb({ stations: st.map((s, j) => (i === j ? { ...s, ...patch } : s)) });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[16px] font-semibold">{a.id ? "Edit aircraft" : a.templateId ? `New profile from ${ac.name}` : "Custom aircraft"}</h2>
        <div className="ml-auto flex gap-2"><button className="btn" onClick={onCancel}><X className="size-4" />Cancel</button><button className="btn-primary" onClick={save} disabled={busy}><Save className="size-4" />{busy ? "Saving…" : "Save aircraft"}</button></div>
      </div>
      {err && <Notice kind="error">{err}</Notice>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Identification">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Registration"><input className="input-mono" value={a.registration} onChange={(e) => set("registration", e.target.value.toUpperCase())} placeholder="ZS-XXX" /></Field>
            <Field label="Name"><input className="input" value={a.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="ICAO type"><input className="input-mono" value={a.icaoType} maxLength={4} onChange={(e) => set("icaoType", e.target.value.toUpperCase())} /></Field>
            <Field label="Manufacturer"><input className="input" value={a.manufacturer} onChange={(e) => set("manufacturer", e.target.value)} /></Field>
            <Field label="Engine type"><select className="input" value={a.engineType} onChange={(e) => set("engineType", e.target.value as AircraftProfile["engineType"])}>{["Turbofan", "Turboprop", "Piston", "Diesel piston"].map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Engines"><NumIn v={a.engines} on={(n) => set("engines", n ?? 1)} /></Field>
            <Field label="Fuel"><select className="input" value={a.fuelType} onChange={(e) => set("fuelType", e.target.value as AircraftProfile["fuelType"])}><option value="JETA1">Jet A-1 (0.80 kg/L)</option><option value="AVGAS">Avgas (0.72 kg/L)</option><option value="JETA1_DIESEL">Jet A-1 diesel engine</option></select></Field>
            <Field label="Wake cat."><select className="input-mono" value={a.wakeCategory} onChange={(e) => set("wakeCategory", e.target.value as AircraftProfile["wakeCategory"])}>{["L", "M", "H", "J"].map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Equipment (FPL item 10)"><input className="input-mono" value={a.equipment} onChange={(e) => set("equipment", e.target.value.toUpperCase())} /></Field>
          </div>
          <Field label="Notes" className="mt-3"><textarea className="input min-h-[60px]" value={a.notes.join("\n")} onChange={(e) => set("notes", e.target.value.split("\n"))} /></Field>
          {a.simNotes && <p className="mt-2 text-[11px] text-ink-3">MSFS: {a.simNotes}</p>}
        </Panel>
        <Panel title="Limits & capacities">
          <table className="tbl">
            <thead><tr><th>Item</th><th>Value</th><th>Provenance</th></tr></thead>
            <tbody>
              {([["mtowKg", "MTOW (kg)"], ["mlwKg", "MLW (kg)"], ["mzfwKg", "MZFW (kg)"], ["fuelCapacityL", "Usable fuel (L)"], ["maxAltitudeFt", "Max altitude (ft)"]] as const).map(([k, l]) => (
                <tr key={k}><td>{l}</td><td className="w-40"><NumIn v={a.specs[k].value} on={(n) => setSpec(k, n)} /></td><td><ProvBadge p={a.specs[k].provenance} /></td></tr>
              ))}
              <tr><td>OEW / DOW (kg)</td><td><NumIn v={a.operatingEmptyKg} on={(n) => setA((p) => ({ ...p, operatingEmptyKg: n, operatingEmptyProvenance: n == null ? "unset" : "user" }))} /></td><td><ProvBadge p={a.operatingEmptyProvenance} /></td></tr>
              <tr><td>Max passengers</td><td><NumIn v={a.maxPassengers} on={(n) => set("maxPassengers", n)} /></td><td /></tr>
              <tr><td>Std pax / bag mass (kg)</td><td><div className="flex gap-1"><NumIn v={a.standardPaxMassKg} on={(n) => set("standardPaxMassKg", n ?? 0)} /><NumIn v={a.standardBagMassKg} on={(n) => set("standardBagMassKg", n ?? 0)} /></div></td><td /></tr>
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-ink-3">{a.specs.sourceNote}{fuelKg != null && ` Usable fuel ≈ ${fmtNum(fuelKg)} kg.`}</p>
        </Panel>
        <Panel title="Performance model (simulator planning)" right={<ProvBadge p={a.custom ? "user" : "estimate"} />}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Cruise Mach"><NumIn v={a.perf.cruiseMach} on={(n) => setPerf("cruiseMach", n)} placeholder="—" /></Field>
            <Field label="Cruise TAS kt" hint="Used if no Mach"><NumIn v={a.perf.cruiseTasKt} on={(n) => setPerf("cruiseTasKt", n)} placeholder="—" /></Field>
            <Field label="Cruise FF kg/h"><NumIn v={a.perf.cruiseFuelFlowKgH} on={(n) => setPerf("cruiseFuelFlowKgH", n ?? 0)} /></Field>
            <Field label="Holding FF kg/h"><NumIn v={a.perf.holdingFuelFlowKgH} on={(n) => setPerf("holdingFuelFlowKgH", n ?? 0)} /></Field>
            <Field label="Climb TAS kt"><NumIn v={a.perf.climbTasKt} on={(n) => setPerf("climbTasKt", n ?? 0)} /></Field>
            <Field label="Climb rate fpm"><NumIn v={a.perf.climbRateFpm} on={(n) => setPerf("climbRateFpm", n ?? 0)} /></Field>
            <Field label="Climb FF kg/h"><NumIn v={a.perf.climbFuelFlowKgH} on={(n) => setPerf("climbFuelFlowKgH", n ?? 0)} /></Field>
            <Field label="Taxi fuel kg"><NumIn v={a.perf.taxiFuelKg} on={(n) => setPerf("taxiFuelKg", n ?? 0)} /></Field>
            <Field label="Descent TAS kt"><NumIn v={a.perf.descentTasKt} on={(n) => setPerf("descentTasKt", n ?? 0)} /></Field>
            <Field label="Descent rate fpm"><NumIn v={a.perf.descentRateFpm} on={(n) => setPerf("descentRateFpm", n ?? 0)} /></Field>
            <Field label="Descent FF kg/h"><NumIn v={a.perf.descentFuelFlowKgH} on={(n) => setPerf("descentFuelFlowKgH", n ?? 0)} /></Field>
            <Field label="FF per tonne kg/h" hint="Mass correction"><NumIn v={a.perf.ffPerTonneKgH} on={(n) => setPerf("ffPerTonneKgH", n ?? 0)} /></Field>
            <Field label="Reference mass kg"><NumIn v={a.perf.referenceMassKg} on={(n) => setPerf("referenceMassKg", n)} placeholder="—" /></Field>
          </div>
          <p className="mt-2 text-[11px] text-ink-3">Tip: fly a leg in MSFS, note the average cruise fuel flow and climb/descent behaviour, and enter them here. The mass correction adds fuel flow per tonne above the reference mass.</p>
        </Panel>
        <Panel title="Weight & balance configuration" right={<ProvBadge p={a.wb.provenance} />}>
          {a.wb.note && <p className="mb-2 text-[11.5px] text-ink-3">{a.wb.note}</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Field label="Arm unit"><select className="input-mono" value={a.wb.armUnit} onChange={(e) => setWb({ armUnit: e.target.value as "in" | "m" })}><option value="in">in</option><option value="m">m</option></select></Field>
            <Field label="Empty mass kg"><NumIn v={a.wb.emptyMassKg} on={(n) => setWb({ emptyMassKg: n })} /></Field>
            <Field label="Empty arm"><NumIn v={a.wb.emptyArm} on={(n) => setWb({ emptyArm: n })} /></Field>
            <Field label="LEMAC"><NumIn v={a.wb.lemac} on={(n) => setWb({ lemac: n })} placeholder="opt." /></Field>
            <Field label="MAC length"><NumIn v={a.wb.macLength} on={(n) => setWb({ macLength: n })} placeholder="opt." /></Field>
          </div>
          <div className="label mt-3">Loading stations</div>
          <table className="tbl">
            <thead><tr><th>Name</th><th>Kind</th><th>Arm</th><th>Max kg</th><th></th></tr></thead>
            <tbody>
              {st.map((s, i) => (
                <tr key={s.id}>
                  <td><input className="input py-1" value={s.name} onChange={(e) => updStation(i, { name: e.target.value })} /></td>
                  <td><select className="input py-1" value={s.kind} onChange={(e) => updStation(i, { kind: e.target.value as LoadingStation["kind"] })}>{["seat", "baggage", "cargo", "fuel", "other"].map((k) => <option key={k}>{k}</option>)}</select></td>
                  <td className="w-24"><NumIn v={s.arm} on={(n) => updStation(i, { arm: n ?? 0 })} /></td>
                  <td className="w-24"><NumIn v={s.maxKg} on={(n) => updStation(i, { maxKg: n })} /></td>
                  <td><button className="btn-ghost text-bad" onClick={() => setWb({ stations: st.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn mt-2" onClick={() => setWb({ stations: [...st, { id: `st${Date.now()}`, name: "Station", kind: "cargo", arm: 0, maxKg: null }] })}><Plus className="size-3.5" />Add station</button>
          <Field label="CG envelope points (mass kg, arm — one per line, in order)" className="mt-3">
            <EnvelopeText env={a.wb.envelope} onChange={(envelope) => setWb({ envelope })} />
          </Field>
        </Panel>
      </div>
    </div>
  );
}

function EnvelopeText({ env, onChange }: { env: [number, number][]; onChange: (e: [number, number][]) => void }) {
  const [text, setText] = useState(env.map(([m, x]) => `${m}, ${x}`).join("\n"));
  const parse = () => onChange(text.split("\n").map((l) => l.trim().split(/[,;\s]+/).map(Number)).filter((p) => p.length >= 2 && p.every(Number.isFinite)).map((p) => [p[0], p[1]] as [number, number]));
  return <textarea className="input-mono min-h-[90px] text-[12px]" value={text} onChange={(e) => setText(e.target.value)} onBlur={parse} placeholder={"680.4, 35.0\n884.5, 35.0\n…"} />;
}
