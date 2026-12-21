"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, ClipboardPaste, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import type { Notam } from "@/lib/notam/parse";
import { useActivePlan } from "../shell/ActivePlan";
import { Panel, Notice, Empty, Badge } from "../ui";
import { NotamList } from "./NotamList";

const LS = "aeronex.manualNotams";

export function NotamCentre() {
  const sp = useSearchParams();
  const { plan } = useActivePlan();
  const [q, setQ] = useState(sp.get("icao") ?? "");
  const [ids, setIds] = useState<string[]>(sp.get("icao") ? sp.get("icao")!.split(",") : []);
  const [paste, setPaste] = useState("");
  const [manual, setManual] = useState<Notam[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { try { setManual(JSON.parse(localStorage.getItem(LS) ?? "[]")); } catch { /* */ } }, []);
  const saveManual = (m: Notam[]) => { setManual(m); localStorage.setItem(LS, JSON.stringify(m)); };
  const routeIds = plan ? [plan.input.departure, plan.input.destination, plan.input.alternate].filter(Boolean) : [];
  const parse = async () => {
    setErr(null);
    try {
      const r = await api<{ notams: Notam[] }>("/api/notams/parse", { json: { text: paste } });
      if (!r.notams.length) { setErr("No NOTAMs recognised in the pasted text."); return; }
      saveManual([...manual.filter((m) => !r.notams.some((n) => n.id === m.id)), ...r.notams]);
      setPaste("");
      const locs = r.notams.map((n) => n.location).filter(Boolean) as string[];
      setIds((prev) => [...new Set([...prev, ...locs])]);
    } catch (e) { setErr((e as Error).message); }
  };
  const unlocated = manual.filter((n) => !n.location || !ids.includes(n.location));
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Panel title="NOTAMs by airport" right={
        <div className="flex flex-wrap gap-2">
          {routeIds.length > 0 && <button className="btn" onClick={() => { setIds(routeIds); setQ(routeIds.join(" ")); }}>Active route ({routeIds.join(", ")})</button>}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setIds(q.toUpperCase().split(/[\s,]+/).filter((s) => /^[A-Z0-9]{4}$/.test(s)).slice(0, 12)); }}>
            <input className="input-mono w-56" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ICAO codes" />
            <button className="btn"><Search className="size-4" />Fetch</button>
          </form>
        </div>
      }>
        {ids.length ? <NotamList ids={ids} extra={manual} showFilters /> : <Empty title="Choose airports">Enter ICAO codes or use the active route. Runway closures, navaid outages and airspace restrictions are highlighted.</Empty>}
      </Panel>
      <div className="space-y-4">
        <Panel title="Paste NOTAMs" right={<ClipboardPaste className="size-4 text-ink-3" />}>
          <p className="mb-2 text-[12px] text-ink-3">Paste ICAO-format NOTAMs from your AIS provider, SimBrief OFP or online network briefing. AERONEX parses Q-codes, validity and schedules and flags closures. Stored in this browser only.</p>
          <textarea className="input-mono min-h-[150px] text-[11.5px] normal-case" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"(A1234/26 NOTAMN\nQ) .../QMRLC/...\nA) XXXX B) 2601011200 C) 2601021800\nE) RWY ... CLSD)"} />
          {err && <Notice kind="error" className="mt-2">{err}</Notice>}
          <button className="btn-primary mt-2 w-full" onClick={parse} disabled={!paste.trim()}>Parse & add</button>
        </Panel>
        <Panel title={`Manual NOTAMs (${manual.length})`} right={manual.length ? <button className="btn-ghost text-bad" onClick={() => saveManual([])}><Trash2 className="size-3.5" />Clear</button> : null}>
          {manual.length === 0 ? <p className="text-[12px] text-ink-3">None stored.</p> : (
            <ul className="space-y-1 text-[12px]">
              {manual.map((n) => <li key={n.id} className="flex items-center gap-2"><span className="mono">{n.id}</span><span className="mono text-cyan">{n.location ?? "?"}</span><Badge>{n.category}</Badge></li>)}
            </ul>
          )}
          {unlocated.length > 0 && <p className="mt-2 text-[11px] text-ink-3">{unlocated.length} manual NOTAM(s) are for airports not currently selected.</p>}
        </Panel>
        <Notice kind="info">Live NOTAMs require a provider. AERONEX supports the FAA NOTAM API (free FAA API-portal credentials; server variables <span className="mono">FAA_NOTAM_CLIENT_ID</span>/<span className="mono">FAA_NOTAM_CLIENT_SECRET</span>). Without it, airports show <b>unavailable</b> — never “no NOTAMs”.</Notice>
      </div>
    </div>
  );
}
