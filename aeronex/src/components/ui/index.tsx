"use client";
import { clsx } from "clsx";
import { AlertTriangle, Info, Loader2, XCircle, CheckCircle2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

export const cx = clsx;

export function Panel({ title, right, children, className, bodyClass }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx("panel", className)}>
      {(title || right) && (
        <header className="panel-h">
          <h2 className="panel-t">{title}</h2>
          <div className="flex items-center gap-2">{right}</div>
        </header>
      )}
      <div className={cx("p-4", bodyClass)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, unit, sub, tone }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; tone?: "good" | "warn" | "bad" | "cyan" }) {
  const c = tone === "good" ? "text-good" : tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : tone === "cyan" ? "text-cyan" : "text-ink";
  return (
    <div className="min-w-0">
      <div className="label">{label}</div>
      <div className={cx("mono text-[20px] font-semibold leading-tight", c)}>
        {value}
        {unit && <span className="ml-1 text-[11px] font-medium text-ink-3">{unit}</span>}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function Badge({ children, tone = "default", title }: { children: ReactNode; tone?: "default" | "good" | "warn" | "bad" | "cyan" | "magenta" | "muted"; title?: string }) {
  const t = {
    default: "border-line-2 text-ink-2 bg-white/[0.03]",
    good: "border-good/40 text-good bg-good/10",
    warn: "border-warn/40 text-warn bg-warn/10",
    bad: "border-bad/40 text-bad bg-bad/10",
    cyan: "border-cyan/40 text-cyan bg-cyan/10",
    magenta: "border-magenta/40 text-magenta bg-magenta/10",
    muted: "border-line text-ink-3",
  }[tone];
  return <span title={title} className={cx("chip", t)}>{children}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return <span className="inline-flex items-center gap-2 text-ink-2"><Loader2 className="size-4 animate-spin text-cyan" />{label}</span>;
}

export function Notice({ kind = "info", children, className }: { kind?: "info" | "warn" | "error" | "ok"; children: ReactNode; className?: string }) {
  const map = {
    info: ["border-sky/30 bg-sky/[0.06] text-ink-2", <Info key="i" className="mt-0.5 size-4 shrink-0 text-sky" />],
    warn: ["border-warn/30 bg-warn/[0.07] text-ink", <AlertTriangle key="w" className="mt-0.5 size-4 shrink-0 text-warn" />],
    error: ["border-bad/40 bg-bad/[0.08] text-ink", <XCircle key="e" className="mt-0.5 size-4 shrink-0 text-bad" />],
    ok: ["border-good/30 bg-good/[0.07] text-ink", <CheckCircle2 key="o" className="mt-0.5 size-4 shrink-0 text-good" />],
  } as const;
  const [cls, icon] = map[kind];
  return <div className={cx("flex gap-2 rounded-lg border px-3 py-2 text-[12.5px]", cls, className)}>{icon}<div className="min-w-0 flex-1">{children}</div></div>;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx("block min-w-0", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-3">{hint}</span>}
    </label>
  );
}

/** Shows data source + time. Every external data block in AERONEX carries one. */
export function DataStamp({ source, time, label = "Fetched", stale, demo }: { source: string; time?: string | null; label?: string; stale?: boolean; demo?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-ink-3">
      {demo && <Badge tone="magenta">DEMO DATA</Badge>}
      {stale && <Badge tone="warn">STALE — refresh failed</Badge>}
      <span>Source: <span className="text-ink-2">{source}</span></span>
      {time && <span>· {label} <span className="mono text-ink-2">{fmtUtc(time)}</span></span>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-ink-3">{icon}</div>}
      <div className="text-[13.5px] font-medium text-ink">{title}</div>
      {children && <div className="max-w-md text-[12.5px] text-ink-3">{children}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, tabs }: { value: T; onChange: (v: T) => void; tabs: { id: T; label: ReactNode }[] }) {
  return (
    <div className="inline-flex rounded-lg border border-line bg-bg-2 p-0.5">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={cx("rounded-md px-3 py-1 text-[12px] font-medium transition", value === t.id ? "bg-panel-2 text-cyan shadow" : "text-ink-3 hover:text-ink")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function FlightCatBadge({ cat }: { cat: string | null }) {
  if (!cat) return <Badge tone="muted">N/A</Badge>;
  const tone = cat === "VFR" ? "good" : cat === "MVFR" ? "cyan" : cat === "IFR" ? "bad" : "magenta";
  return <Badge tone={tone}>{cat}</Badge>;
}

// ---------- formatting helpers
export function fmtUtc(iso: string | null | undefined, withDate = true): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
  return withDate ? `${String(d.getUTCDate()).padStart(2, "0")} ${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][d.getUTCMonth()]} ${hm}` : hm;
}
export const fmtDur = (min: number | null | undefined) => {
  if (min == null || !Number.isFinite(min)) return "—";
  const m = Math.round(min);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
export const fmtNum = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
export const fmtDeg = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "—" : String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, "0"));
export const ageMin = (iso: string | null | undefined) => (iso ? Math.round((Date.now() - new Date(iso).getTime()) / 60000) : null);

/** Parse "1214", "12:14" or "12.14" into "12:14" (24 h); null if invalid. */
export function parseHhmm(v: string): string | null {
  const m = /^\s*([01]?\d|2[0-3])[:.h]?([0-5]\d)\s*z?\s*$/i.exec(v);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

/** 24-hour UTC time entry (HHMM). Commits only valid times; shows invalid input in red. */
export function TimeField({ value, onChange }: { value: string; onChange: (hhmm: string) => void }) {
  const [draft, setDraft] = useState(value.replace(":", ""));
  useEffect(() => { setDraft((d) => (parseHhmm(d) === value ? d : value.replace(":", ""))); }, [value]);
  const ok = parseHhmm(draft) != null;
  return <input className={cx("input-mono", !ok && "border-bad")} inputMode="numeric" maxLength={5} value={draft} onChange={(e) => { setDraft(e.target.value); const v = parseHhmm(e.target.value); if (v) onChange(v); }} />;
}
