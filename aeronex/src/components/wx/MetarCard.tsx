"use client";
import type { Metar, Taf } from "@/lib/weather/types";
import { FlightCatBadge, fmtUtc, ageMin, fmtNum, cx, Badge } from "../ui";

export function windText(dir: number | "VRB" | null, kt: number | null, gust: number | null) {
  if (kt == null) return "—";
  if (kt === 0) return "CALM";
  const d = dir === "VRB" ? "VRB" : dir == null ? "///" : String(dir).padStart(3, "0");
  return `${d}°/${kt}${gust ? `G${gust}` : ""} kt`;
}

export function MetarCard({ m, label, compact = false }: { m: Metar; label?: string; compact?: boolean }) {
  const age = ageMin(m.observed);
  const old = age != null && age > 90;
  const spread = m.tempC != null && m.dewpointC != null ? m.tempC - m.dewpointC : null;
  return (
    <div className="rounded-lg border border-line bg-bg-2/60 p-3">
      <div className="flex items-center gap-2">
        {label && <span className="text-[10px] font-semibold uppercase tracking-widest text-ink-3">{label}</span>}
        <span className="mono text-[14px] font-bold text-cyan">{m.station}</span>
        <FlightCatBadge cat={m.flightCategory} />
        <span className={cx("mono ml-auto text-[10.5px]", old ? "text-warn" : "text-ink-3")}>OBS {fmtUtc(m.observed)}{age != null && ` · ${age} min ago`}</span>
      </div>
      {!compact && m.name && <div className="mt-0.5 truncate text-[11px] text-ink-3">{m.name}</div>}
      <div className="mono mt-2 break-words rounded bg-black/30 px-2 py-1.5 text-[12px] leading-relaxed text-ink">{m.raw}</div>
      <div className={cx("mt-2 grid gap-x-4 gap-y-1 text-[12px]", compact ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-6")}>
        <Cell l="Wind" v={windText(m.windDir, m.windKt, m.gustKt)} warn={(m.gustKt ?? 0) >= 25 || (m.windKt ?? 0) >= 25} />
        <Cell l="Vis" v={m.visibilityM != null ? (m.visibilityM >= 9999 ? "≥10 km" : m.visibilityM >= 5000 ? `${fmtNum(m.visibilityM / 1000, 1)} km` : `${fmtNum(m.visibilityM)} m`) : "—"} warn={(m.visibilityM ?? 9999) < 1500} />
        <Cell l="Ceiling" v={m.ceilingFt != null ? `${fmtNum(m.ceilingFt)} ft` : "None"} warn={(m.ceilingFt ?? 99999) < 1000} />
        <Cell l="Temp/Dew" v={m.tempC != null ? `${m.tempC}/${m.dewpointC ?? "—"} °C` : "—"} warn={spread != null && spread <= 2} />
        <Cell l="QNH" v={m.qnhHpa != null ? `${Math.round(m.qnhHpa)} hPa` : "—"} sub={m.qnhHpa != null ? `${(m.qnhHpa * 0.0295300).toFixed(2)} inHg` : undefined} />
        <Cell l="Weather" v={m.wx || "—"} warn={!!m.wx && /TS|FZ|\+|SN|GR|FG/.test(m.wx)} />
      </div>
      {!compact && m.clouds.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">{m.clouds.map((c, i) => <Badge key={i} tone={["BKN", "OVC", "OVX"].includes(c.cover) ? "warn" : "default"}>{c.cover}{c.baseFt != null ? ` ${fmtNum(c.baseFt)}ft` : ""}{c.type ? ` ${c.type}` : ""}</Badge>)}</div>
      )}
      {m.wx && /TS/.test(m.wx) && <div className="mt-2 text-[11.5px] font-medium text-bad">⚠ Thunderstorm reported</div>}
    </div>
  );
}

function Cell({ l, v, sub, warn }: { l: string; v: string; sub?: string; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[9.5px] font-semibold uppercase tracking-widest text-ink-3">{l}</div>
      <div className={cx("mono break-words", warn ? "text-warn" : "text-ink")}>{v}</div>
      {sub && <div className="mono text-[10px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function TafView({ t }: { t: Taf }) {
  return (
    <div className="rounded-lg border border-line bg-bg-2/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-ink-3">TAF</span>
        <span className="mono text-[14px] font-bold text-cyan">{t.station}</span>
        <span className="mono ml-auto text-[10.5px] text-ink-3">ISSUED {fmtUtc(t.issued)} · VALID {fmtUtc(t.validFrom)} – {fmtUtc(t.validTo)}</span>
      </div>
      <pre className="mono mt-2 whitespace-pre-wrap break-words rounded bg-black/30 px-2 py-1.5 text-[12px] leading-relaxed">{t.raw.replace(/\s+(BECMG|TEMPO|FM\d{6}|PROB\d{2})/g, "\n  $1")}</pre>
      {t.periods.length > 0 && (
        <div className="mt-2 overflow-auto">
          <table className="tbl">
            <thead><tr><th>Period</th><th>Change</th><th>Wind</th><th>Vis</th><th>Wx</th><th>Clouds</th></tr></thead>
            <tbody>
              {t.periods.map((p, i) => (
                <tr key={i}>
                  <td className="mono whitespace-nowrap">{fmtUtc(p.from, false)}–{fmtUtc(p.to, false)}</td>
                  <td className="mono">{p.change ?? "BASE"}{p.probability ? ` ${p.probability}%` : ""}</td>
                  <td className="mono">{windText(p.windDir, p.windKt, p.gustKt)}</td>
                  <td className="mono">{p.visibility != null ? `${p.visibility.replace("+", "")}${p.visibility.endsWith("+") ? "+" : ""} SM` : "—"}</td>
                  <td className="mono">{p.wx ?? ""}</td>
                  <td className="mono">{p.clouds.map((c) => `${c.cover}${c.baseFt != null ? Math.round(c.baseFt / 100).toString().padStart(3, "0") : ""}${c.type ?? ""}`).join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-ink-3">Visibility as decoded by AWC (statute miles).</p>
        </div>
      )}
    </div>
  );
}
