"use client";
import { useEffect, useRef, useState } from "react";
import { Database, Upload, RefreshCw, KeyRound, LogOut, Gamepad2, Monitor, CheckCircle2, XCircle } from "lucide-react";
import { api, useApi } from "@/lib/client";
import type { UserSettings } from "@/lib/settings";
import type { StatusDTO } from "@/lib/dto";
import type { AircraftProfile } from "@/lib/aircraft/types";
import { Panel, Notice, Field, Badge, Spinner, fmtUtc, fmtNum, cx } from "../ui";

export function SettingsPage() {
  const s = useApi<{ settings: UserSettings; user: { name: string; email: string } }>("/api/settings");
  const ac = useApi<{ fleet: AircraftProfile[]; templates: AircraftProfile[] }>("/api/aircraft");
  const [draft, setDraft] = useState<UserSettings | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (s.data && !draft) setDraft(s.data.settings); }, [s.data, draft]);
  if (!draft) return <Spinner label="Loading settings" />;
  const set = <K extends keyof UserSettings>(k: K, v: UserSettings[K]) => setDraft({ ...draft, [k]: v });
  const fp = draft.fuelPolicy;
  const setFp = (k: keyof typeof fp, v: number | null) => set("fuelPolicy", { ...fp, [k]: v });
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const save = async () => {
    setErr(null); setSaved(null);
    try { const r = await api<{ settings: UserSettings }>("/api/settings", { json: { settings: draft } }); setDraft(r.settings); setSaved("Settings saved."); } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Panel title="Preferences" right={<button className="btn-primary" onClick={save}>Save</button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mass unit"><select className="input" value={draft.massUnit} onChange={(e) => set("massUnit", e.target.value as "kg" | "lb")}><option value="kg">Kilograms (kg)</option><option value="lb">Pounds (lb)</option></select></Field>
            <Field label="Default aircraft">
              <select className="input" value={draft.defaultAircraftId} onChange={(e) => set("defaultAircraftId", e.target.value)}>
                {ac.data?.fleet.length ? <optgroup label="My fleet">{ac.data.fleet.map((a) => <option key={a.id} value={a.id}>{a.name} {a.registration}</option>)}</optgroup> : null}
                <optgroup label="Templates">{ac.data?.templates.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>
              </select>
            </Field>
            <Field label="SimBrief username" hint="Used to fetch your latest OFP. Usernames are public identifiers; no password is stored."><input className="input" value={draft.simbriefUsername} onChange={(e) => set("simbriefUsername", e.target.value.trim())} /></Field>
            <Field label="Map basemap" hint="OpenFreeMap is an online vector basemap; AERONEX falls back to the built-in map if it cannot load.">
              <select className="input" value={draft.mapBasemap} onChange={(e) => set("mapBasemap", e.target.value as UserSettings["mapBasemap"])}><option value="aeronex">AERONEX built-in (offline)</option><option value="openfreemap">OpenFreeMap dark (online)</option></select>
            </Field>
            <label className="col-span-full flex items-center gap-2 text-[12.5px]"><input type="checkbox" checked={draft.showMagnetic} onChange={(e) => set("showMagnetic", e.target.checked)} /> Show magnetic courses/headings in the navlog (variation from WMM2025)</label>
          </div>
        </Panel>
        <Panel title="Fuel policy" right={<button className="btn-primary" onClick={save}>Save</button>}>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Contingency % of trip"><input className="input-mono" inputMode="decimal" value={fp.contingencyPct} onChange={(e) => setFp("contingencyPct", Number(e.target.value) || 0)} /></Field>
            <Field label="Contingency minimum (min hold)"><input className="input-mono" inputMode="numeric" value={fp.contingencyMinMinutes} onChange={(e) => setFp("contingencyMinMinutes", Number(e.target.value) || 0)} /></Field>
            <Field label="Final reserve (min)" hint="Blank = 30 turbine / 45 piston"><input className="input-mono" inputMode="numeric" value={fp.finalReserveMinutes ?? ""} onChange={(e) => setFp("finalReserveMinutes", num(e.target.value))} /></Field>
            <Field label="Additional fuel (kg)"><input className="input-mono" inputMode="numeric" value={fp.additionalKg} onChange={(e) => setFp("additionalKg", Number(e.target.value) || 0)} /></Field>
            <Field label="Extra / discretionary (kg)"><input className="input-mono" inputMode="numeric" value={fp.extraKg} onChange={(e) => setFp("extraKg", Number(e.target.value) || 0)} /></Field>
            <Field label="Taxi fuel (kg)" hint="Blank = aircraft profile value"><input className="input-mono" inputMode="numeric" value={fp.taxiKg ?? ""} onChange={(e) => setFp("taxiKg", num(e.target.value))} /></Field>
          </div>
          <p className="mt-2 text-[11px] text-ink-3">Based on the ICAO Annex 6 structure (taxi, trip, contingency, alternate, final reserve, additional, extra). Fuel values are always entered in kg here; planner displays follow the mass unit setting. This is a simulation planning tool — not an approved operator fuel scheme.</p>
        </Panel>
        {saved && <Notice kind="ok">{saved}</Notice>}
        {err && <Notice kind="error">{err}</Notice>}
        <SimulatorPanel platform={draft.platform} onChange={(p) => set("platform", p)} onSave={save} />
      </div>
      <div className="space-y-4">
        <DataStatus />
        <NavdataImport />
        <AccountPanel name={s.data?.user.name ?? ""} email={s.data?.user.email ?? ""} />
      </div>
    </div>
  );
}

function SimulatorPanel({ platform, onChange, onSave }: { platform: UserSettings["platform"]; onChange: (p: UserSettings["platform"]) => void; onSave: () => void }) {
  const opts: { id: UserSettings["platform"]; label: string; icon: typeof Monitor }[] = [
    { id: "pc", label: "PC", icon: Monitor }, { id: "xbox", label: "Xbox Series X|S", icon: Gamepad2 }, { id: "ps5", label: "PlayStation 5", icon: Gamepad2 },
  ];
  return (
    <Panel title={<span id="simulator">Simulator — Microsoft Flight Simulator 2024</span>} right={<button className="btn-primary" onClick={onSave}>Save</button>}>
      <div className="mb-3 flex flex-wrap gap-2">
        {opts.map(({ id, label, icon: Icon }) => <button key={id} className={cx("btn", platform === id && "border-cyan text-cyan")} onClick={() => onChange(id)}><Icon className="size-4" />{label}</button>)}
      </div>
      {platform === "pc" ? (
        <div className="space-y-2 text-[12.5px] text-ink-2">
          <p><b className="text-ink">Flight plan:</b> export a <span className="mono">.PLN</span> from the planner or briefing and load it in the MSFS World Map (Load/Save), or plan in SimBrief and import the OFP here so both use the same route.</p>
          <p><b className="text-ink">Live tracking:</b> the reference SimConnect bridge in <span className="mono">aeronex/bridge/</span> reads position, altitude, speed and fuel through SimConnect and posts them to AERONEX with your bridge token (Flight Tracking page). It is a minimal reference script — review it before use.</p>
        </div>
      ) : (
        <div className="space-y-2 text-[12.5px] text-ink-2">
          <Notice kind="warn">{platform === "ps5" ? "MSFS 2024 on PlayStation 5" : "MSFS on Xbox"} does not offer SimConnect, file import of flight plans or any supported external telemetry interface. AERONEX therefore cannot connect to the console, read live data from it or push a flight plan into it.</Notice>
          <p><b className="text-ink">Recommended workflow:</b></p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Plan the flight in SimBrief (with your SimBrief username saved above) and import it into AERONEX via <i>Flight Planner → Import SimBrief</i> — or plan directly in AERONEX.</li>
            <li>Review the dispatch briefing, weather, NOTAMs and fuel here on a tablet or laptop next to the TV.</li>
            <li>In the sim, load the SimBrief plan through the MSFS 2024 EFB if your version offers it, or enter the route in the World Map / aircraft FMS manually, using the AERONEX navlog or Text OFP as your reference.</li>
            <li>During flight, record position reports on the Flight Tracking page — they are labelled MANUAL, never as live telemetry.</li>
            <li>After landing, add the flight to the simulator logbook.</li>
          </ol>
        </div>
      )}
    </Panel>
  );
}

function DataStatus() {
  const [probe, setProbe] = useState(false);
  const st = useApi<StatusDTO>(probe ? "/api/status?probe=1" : "/api/status");
  const d = st.data;
  return (
    <Panel title="Data sources & API status" right={<button className="btn" onClick={() => (probe ? st.reload() : setProbe(true))} disabled={st.loading}><RefreshCw className={cx("size-4", st.loading && "animate-spin")} />Test connections</button>}>
      {!d ? <Spinner /> : (
        <div className="space-y-3 text-[12.5px]">
          <div className="rounded-md border border-line bg-bg-2 p-3">
            <div className="flex items-center gap-2 font-semibold"><Database className="size-4 text-cyan" />Airport database (OurAirports, public domain)</div>
            {d.nav.ourairports ? <div className="mt-1 text-ink-2">{fmtNum(d.nav.ourairports.counts.airports)} airports · {fmtNum(d.nav.ourairports.counts.runways)} runways · {fmtNum(d.nav.ourairports.counts.navaids)} navaids · built {fmtUtc(d.nav.ourairports.builtAt)}</div> : <div className="mt-1 text-warn">Not built — run <span className="mono">npm run data:ourairports</span>.</div>}
            <div className="mt-1 text-[11px] text-ink-3">Community-maintained; not an AIRAC source. Verify against official AIP charts.</div>
          </div>
          <div className="rounded-md border border-line bg-bg-2 p-3">
            <div className="flex items-center gap-2 font-semibold"><Database className="size-4 text-cyan" />Navigation data (fixes, airways, procedures)</div>
            {d.nav.navdata ? (
              <div className="mt-1 text-ink-2">
                <div>{d.nav.navdata.source} {d.nav.navdata.cycle ? <Badge tone="cyan">AIRAC {d.nav.navdata.cycle}</Badge> : <Badge tone="warn">cycle unknown</Badge>}</div>
                {d.nav.navdata.counts && <div>{fmtNum(d.nav.navdata.counts.fixes)} fixes · {fmtNum(d.nav.navdata.counts.navaids)} navaids · {fmtNum(d.nav.navdata.counts.airwaySegments)} airway segments · procedures for {fmtNum(d.nav.navdata.counts.procedureAirports)} airports</div>}
                <div className="text-[11px] text-ink-3">Imported {fmtUtc(d.nav.navdata.importedAt)}{d.nav.navdata.copyright ? ` · ${d.nav.navdata.copyright}` : ""}. The cycle shown is what the data file declares; AERONEX cannot verify that it is the current effective cycle.</div>
              </div>
            ) : <div className="mt-1 text-warn">No AIRAC navigation data imported. Routes can use airports, navaids, coordinates and SimBrief OFPs; named fixes, airways and SID/STAR/approaches need an import (below).</div>}
          </div>
          <table className="tbl">
            <thead><tr><th>Provider</th><th>Auth</th><th>Status</th></tr></thead>
            <tbody>
              {Object.entries(d.providers).map(([k, p]) => (
                <tr key={k}>
                  <td>{p.name}</td><td className="text-ink-3">{p.auth}</td>
                  <td>{!p.configured ? <Badge tone="muted">Not configured</Badge> : p.ok === true ? <Badge tone="good"><CheckCircle2 className="size-3" />OK {p.ms} ms</Badge> : p.ok === false ? <Badge tone="bad" title={p.error}><XCircle className="size-3" />Unreachable</Badge> : <Badge tone="cyan">Configured</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {Object.values(d.providers).some((p) => p.ok === false) && <p className="text-[11px] text-ink-3">Unreachable providers: the server could not connect (network policy, outage or rate limit). Affected features show “unavailable” rather than invented data.</p>}
        </div>
      )}
    </Panel>
  );
}

function NavdataImport() {
  const ref = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [label, setLabel] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ kind: "ok" | "error"; text: string; warnings?: string[] } | null>(null);
  const pick = (list: FileList | null) => {
    const all = [...(list ?? [])].filter((f) => /\.dat$/i.test(f.name) && (/earth_(fix|nav|awy)\.dat$/i.test(f.name) || /^[A-Z0-9]{3,4}\.dat$/i.test(f.name)));
    setFiles(all); setResult(null);
  };
  const run = async () => {
    setResult(null);
    const earth = files.filter((f) => /earth_/i.test(f.name));
    const cifp = files.filter((f) => !/earth_/i.test(f.name));
    const batches: File[][] = [];
    if (earth.length) batches.push(earth);
    for (let i = 0; i < cifp.length; i += 300) batches.push(cifp.slice(i, i + 300));
    let tot = { fixes: 0, navaids: 0, airwaySegments: 0, procedureAirports: 0, cycle: null as string | null, warnings: [] as string[] };
    try {
      for (let b = 0; b < batches.length; b++) {
        setProgress(`Importing batch ${b + 1} of ${batches.length}…`);
        const fd = new FormData();
        fd.set("label", label || "X-Plane format nav data (uploaded)");
        for (const f of batches[b]) fd.append("files", f, f.name);
        const r = await api<{ report: { cycle: string | null; fixes: number; navaids: number; airwaySegments: number; procedureAirports: number; warnings: string[] } }>("/api/navdata/import", { method: "POST", body: fd });
        tot = { fixes: tot.fixes + r.report.fixes, navaids: tot.navaids + r.report.navaids, airwaySegments: tot.airwaySegments + r.report.airwaySegments, procedureAirports: tot.procedureAirports + r.report.procedureAirports, cycle: r.report.cycle ?? tot.cycle, warnings: [...tot.warnings, ...r.report.warnings] };
      }
      setResult({ kind: "ok", text: `Imported ${fmtNum(tot.fixes)} fixes, ${fmtNum(tot.navaids)} navaids, ${fmtNum(tot.airwaySegments)} airway segments, procedures for ${fmtNum(tot.procedureAirports)} airports${tot.cycle ? ` — AIRAC ${tot.cycle}` : ""}. Reload the page to refresh the AIRAC badge.`, warnings: tot.warnings });
    } catch (e) { setResult({ kind: "error", text: (e as Error).message }); }
    setProgress(null);
  };
  return (
    <Panel title="Import AIRAC navigation data">
      <div className="space-y-2 text-[12.5px] text-ink-2">
        <p>AERONEX does not ship AIRAC data — it is licensed. Import data you are entitled to use in the open <b className="text-ink">X-Plane 11/12 format</b> (e.g. the files that ship with X-Plane, or a Navigraph/Aerosoft subscription download for X-Plane):</p>
        <ul className="list-disc pl-5 text-[12px]"><li><span className="mono">earth_fix.dat</span>, <span className="mono">earth_nav.dat</span>, <span className="mono">earth_awy.dat</span></li><li>the <span className="mono">CIFP</span> folder (one <span className="mono">ICAO.dat</span> per airport) for SID/STAR/approaches</li></ul>
        <p className="text-[11px] text-ink-3">The data stays on this server and is only used for your planning. Re-importing replaces the previous data of the same kind.</p>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
        <input className="input" placeholder="Label (e.g. Navigraph 2601 X-Plane 12)" value={label} onChange={(e) => setLabel(e.target.value)} />
        <div className="flex gap-2">
          <button className="btn" onClick={() => { if (ref.current) { ref.current.removeAttribute("webkitdirectory"); ref.current.click(); } }}>Choose files</button>
          <button className="btn" onClick={() => { if (ref.current) { ref.current.setAttribute("webkitdirectory", ""); ref.current.click(); } }}>Choose folder</button>
        </div>
      </div>
      <input ref={ref} type="file" multiple accept=".dat" className="hidden" onChange={(e) => pick(e.target.files)} />
      {files.length > 0 && <div className="mt-2 text-[12px]">{files.filter((f) => /earth_/i.test(f.name)).map((f) => f.name).join(", ") || "No earth_*.dat files"} · {fmtNum(files.filter((f) => !/earth_/i.test(f.name)).length)} CIFP airport files</div>}
      <button className="btn-primary mt-3" disabled={!files.length || !!progress} onClick={run}><Upload className="size-4" />{progress ?? "Import"}</button>
      {result && <Notice kind={result.kind} className="mt-3">{result.text}{result.warnings?.length ? <details className="mt-1"><summary>{result.warnings.length} warnings</summary><ul className="mono text-[10.5px]">{result.warnings.slice(0, 50).map((w, i) => <li key={i}>{w}</li>)}</ul></details> : null}</Notice>}
    </Panel>
  );
}

function AccountPanel({ name, email }: { name: string; email: string }) {
  const [cur, setCur] = useState(""); const [next, setNext] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [token, setToken] = useState<string | null>(null);
  return (
    <Panel title="Account & security">
      <div className="text-[12.5px]"><b>{name}</b> <span className="text-ink-3">{email}</span></div>
      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input type="password" className="input" placeholder="Current password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
        <input type="password" className="input" placeholder="New password (8+)" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <button className="btn" onClick={async () => { try { await api("/api/auth/password", { json: { current: cur, next } }); setMsg({ kind: "ok", text: "Password changed." }); setCur(""); setNext(""); } catch (e) { setMsg({ kind: "error", text: (e as Error).message }); } }}><KeyRound className="size-4" />Change</button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn" onClick={async () => { if (!confirm("Rotate the bridge token? Any running SimConnect bridge must be updated.")) return; const r = await api<{ token: string }>("/api/settings/bridge-token", { method: "POST" }); setToken(r.token); }}><RefreshCw className="size-4" />Rotate bridge token</button>
        <button className="btn-danger" onClick={async () => { await api("/api/auth/logout", { method: "POST" }); window.location.href = "/login"; }}><LogOut className="size-4" />Sign out</button>
      </div>
      {token && <div className="mono mt-2 break-all rounded bg-bg-2 px-2 py-1 text-[11px]">New token: {token}</div>}
      {msg && <Notice kind={msg.kind} className="mt-3">{msg.text}</Notice>}
    </Panel>
  );
}
