"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { cx } from "../ui";

interface Res { icao: string; iata: string | null; name: string; city: string; country: string; type: string; }

/** ICAO input that resolves and shows the airport name; offers suggestions while typing names. */
export function AirportField({ label, value, onChange, placeholder, required }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; required?: boolean }) {
  const [res, setRes] = useState<Res[]>([]);
  const [focus, setFocus] = useState(false);
  const [resolved, setResolved] = useState<Res | null | undefined>(undefined);
  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) { setRes([]); setResolved(undefined); return; }
    const t = setTimeout(async () => {
      try {
        const d = await api<{ results: Res[] }>(`/api/airports/search?q=${encodeURIComponent(q)}`);
        setRes(d.results.slice(0, 8));
        setResolved(d.results.find((r) => r.icao === q.toUpperCase()) ?? null);
      } catch { /* ignore */ }
    }, 220);
    return () => clearTimeout(t);
  }, [value]);
  return (
    <div className="relative min-w-0">
      <span className="label">{label}{required && <span className="text-cyan"> *</span>}</span>
      <input className="input-mono" value={value} placeholder={placeholder} maxLength={40}
        onChange={(e) => onChange(e.target.value.toUpperCase())} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} />
      <div className={cx("mt-0.5 h-4 truncate text-[10.5px]", resolved ? "text-ink-2" : "text-ink-3")}>
        {resolved ? `${resolved.name}, ${resolved.city || resolved.country}` : value.length === 4 && resolved === null ? <span className="text-warn">Not found</span> : ""}
      </div>
      {focus && res.length > 0 && !(resolved && res.length === 1) && (
        <div className="absolute left-0 right-0 top-[58px] z-30 max-h-64 overflow-auto rounded-lg border border-line-2 bg-panel-2 shadow-2xl">
          {res.map((r) => (
            <button key={r.icao} type="button" onMouseDown={() => onChange(r.icao)} className="flex w-full items-baseline gap-2 px-2.5 py-1.5 text-left hover:bg-cyan/10">
              <span className="mono w-11 shrink-0 font-semibold text-cyan">{r.icao}</span>
              <span className="truncate text-[12px]">{r.name}</span>
              <span className="ml-auto shrink-0 text-[10.5px] text-ink-3">{r.country}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
