"use client";
import { useMemo, useState } from "react";
import { useApi } from "@/lib/client";
import type { Notam, NotamCategory } from "@/lib/notam/parse";
import { isActive } from "@/lib/notam/parse";
import { Badge, Notice, Spinner, fmtUtc, cx, DataStamp } from "../ui";

export interface NotamResp { configured: boolean; source: string | null; results: { icao: string; status: "ok" | "unavailable"; reason?: string; fetchedAt?: string; stale?: boolean; notams: Notam[] }[] }

const CAT_TONE: Partial<Record<NotamCategory, "bad" | "warn" | "cyan" | "magenta">> = { RUNWAY: "bad", ILS: "warn", NAVAID: "warn", TAXIWAY: "cyan", AIRSPACE: "magenta", OBSTACLE: "warn" };

export function NotamCard({ n }: { n: Notam }) {
  const active = isActive(n);
  return (
    <li className={cx("rounded-lg border p-2.5", n.severity === "critical" ? "border-bad/40 bg-bad/[0.05]" : n.severity === "caution" ? "border-warn/30 bg-warn/[0.04]" : "border-line bg-bg-2/60")}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mono text-[12px] font-semibold">{n.id}</span>
        {n.location && <span className="mono text-[11px] text-cyan">{n.location}</span>}
        <Badge tone={CAT_TONE[n.category] ?? "default"}>{n.category}</Badge>
        {n.severity === "critical" && <Badge tone="bad">CLOSED / U/S</Badge>}
        {!active && <Badge tone="muted">{n.start && new Date(n.start) > new Date() ? "FUTURE" : "EXPIRED"}</Badge>}
        {n.qcode && <span className="mono text-[10.5px] text-ink-3">{n.qcode}</span>}
        <span className="mono ml-auto text-[10.5px] text-ink-3">{fmtUtc(n.start)} – {n.permanent ? "PERM" : fmtUtc(n.end)}{n.endEstimated ? " EST" : ""}</span>
      </div>
      {n.schedule && <div className="mono mt-1 text-[11px] text-ink-2">Schedule: {n.schedule}</div>}
      {(n.lowerFl != null || n.upperFl != null) && n.category === "AIRSPACE" && <div className="mono text-[11px] text-ink-2">FL{String(n.lowerFl ?? 0).padStart(3, "0")}–FL{String(n.upperFl ?? 999).padStart(3, "0")}</div>}
      <p className="mono mt-1 whitespace-pre-wrap text-[12px] leading-relaxed text-ink">{n.text}</p>
      <div className="mt-1 text-[10px] text-ink-3">Source: {n.source}</div>
    </li>
  );
}

export function NotamFilters({ cats, setCats, activeOnly, setActiveOnly }: { cats: Set<NotamCategory>; setCats: (s: Set<NotamCategory>) => void; activeOnly: boolean; setActiveOnly: (v: boolean) => void }) {
  const all: NotamCategory[] = ["RUNWAY", "TAXIWAY", "APRON", "LIGHTING", "ILS", "NAVAID", "AIRSPACE", "PROCEDURE", "COMMS", "SERVICES", "OBSTACLE", "WARNING", "AERODROME", "OTHER"];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {all.map((c) => (
        <button key={c} onClick={() => { const s = new Set(cats); if (s.has(c)) s.delete(c); else s.add(c); setCats(s); }} className={cx("chip cursor-pointer", cats.size === 0 || cats.has(c) ? "border-cyan/50 text-cyan" : "border-line text-ink-3")}>{c}</button>
      ))}
      {cats.size > 0 && <button className="btn-ghost text-[11px]" onClick={() => setCats(new Set())}>All</button>}
      <label className="ml-2 flex items-center gap-1.5 text-[12px] text-ink-2"><input type="checkbox" className="accent-cyan-400" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />Active now</label>
    </div>
  );
}

/** NOTAMs from the configured provider. "Unavailable" is never displayed as "no NOTAMs". */
export function NotamList({ ids, extra = [], showFilters = false }: { ids: string[]; extra?: Notam[]; showFilters?: boolean }) {
  const list = ids.filter(Boolean);
  const r = useApi<NotamResp>(list.length ? `/api/notams?icao=${list.join(",")}` : null);
  const [cats, setCats] = useState<Set<NotamCategory>>(new Set());
  const [activeOnly, setActiveOnly] = useState(false);
  const filt = useMemo(() => (n: Notam) => (cats.size === 0 || cats.has(n.category)) && (!activeOnly || isActive(n)), [cats, activeOnly]);
  if (!list.length && !extra.length) return null;
  return (
    <div className="space-y-3">
      {showFilters && <NotamFilters cats={cats} setCats={setCats} activeOnly={activeOnly} setActiveOnly={setActiveOnly} />}
      {r.loading && <Spinner label="Fetching NOTAMs…" />}
      {r.error && <Notice kind="error">NOTAM request failed: {r.error}</Notice>}
      {r.data?.results.map((res) => {
        const manual = extra.filter((n) => n.location === res.icao);
        const items = [...res.notams, ...manual].filter(filt).sort((a, b) => (a.severity === "critical" ? -1 : 0) - (b.severity === "critical" ? -1 : 0));
        return (
          <div key={res.icao}>
            <div className="mb-1.5 flex items-center gap-2"><span className="mono text-[13px] font-bold text-cyan">{res.icao}</span>
              {res.status === "unavailable" ? <Badge tone="warn">NOTAMS UNAVAILABLE</Badge> : <Badge tone={res.notams.length ? "default" : "good"}>{res.notams.length} from provider</Badge>}
              {manual.length > 0 && <Badge tone="magenta">{manual.length} manual</Badge>}
            </div>
            {res.status === "unavailable" && <Notice kind="warn">NOTAM information is <b>not available</b> for {res.icao} — this does <b>not</b> mean there are no NOTAMs. {res.reason}</Notice>}
            {res.status === "ok" && res.notams.length === 0 && <Notice kind="ok">Provider returned no NOTAMs for {res.icao}.</Notice>}
            {items.length > 0 && <ul className="space-y-1.5">{items.map((n, i) => <NotamCard key={n.id + i} n={n} />)}</ul>}
            {res.status === "ok" && res.fetchedAt && <div className="mt-1"><DataStamp source={r.data?.source ?? ""} time={res.fetchedAt} stale={res.stale} /></div>}
          </div>
        );
      })}
    </div>
  );
}
