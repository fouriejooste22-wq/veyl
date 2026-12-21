"use client";
import { useMemo } from "react";
import { useApi } from "@/lib/client";
import type { Pirep, Sigmet } from "@/lib/weather/types";
import type { RoutePoint } from "@/lib/route/types";
import { distanceNm } from "@/lib/calc/geo";
import { Badge, DataStamp, Notice, Spinner, fmtUtc } from "../ui";

function nearRoute(coords: [number, number][], route: RoutePoint[] | null | undefined, nm = 150) {
  if (!route?.length) return true;
  return coords.some(([lon, lat]) => route.some((p) => distanceNm(p, { lat, lon }) < nm));
}

export function Hazards({ route, onlyNearRoute = false }: { route?: RoutePoint[] | null; onlyNearRoute?: boolean }) {
  const s = useApi<{ sigmets: Sigmet[]; source: string; fetchedAt: string; stale: boolean }>("/api/weather/sigmets", { refreshMs: 10 * 60_000 });
  const bbox = useMemo(() => {
    if (!route?.length) return null;
    const lats = route.map((p) => p.lat), lons = route.map((p) => p.lon);
    return [Math.min(...lats) - 2, Math.min(...lons) - 2, Math.max(...lats) + 2, Math.max(...lons) + 2].map((v) => v.toFixed(1)).join(",");
  }, [route]);
  const p = useApi<{ pireps: Pirep[]; source: string; fetchedAt: string; stale: boolean }>(bbox ? `/api/weather/pireps?bbox=${bbox}` : "/api/weather/pireps");
  const sig = (s.data?.sigmets ?? []).filter((x) => !onlyNearRoute || nearRoute(x.coords, route));
  const pireps = (p.data?.pireps ?? []).filter((x) => x.turbulence || x.icing).slice(0, 60);
  const tone = (h: string) => (/TS|CONV/.test(h) ? "bad" : /TURB|MTW/.test(h) ? "warn" : /ICE/.test(h) ? "cyan" : /VA|TC/.test(h) ? "magenta" : "default") as "bad";
  return (
    <div className="space-y-4">
      <div>
        <div className="label">SIGMET / AIRMET {onlyNearRoute && route ? "within 150 NM of route" : "(active, worldwide)"}</div>
        {s.loading && !s.data && <Spinner label="Loading SIGMETs…" />}
        {s.error && <Notice kind="error">SIGMETs unavailable: {s.error}</Notice>}
        {s.data && (sig.length === 0 ? <Notice kind="ok">No active SIGMET/AIRMET {onlyNearRoute ? "near the route" : ""} in the AWC feed.</Notice> : (
          <ul className="max-h-[420px] space-y-2 overflow-auto pr-1">
            {sig.map((x) => (
              <li key={x.id} className="rounded-lg border border-line bg-bg-2/60 p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={tone(x.hazard)}>{x.hazard || "—"}</Badge>
                  <span className="text-[11px] text-ink-2">{x.kind}{x.qualifier ? ` · ${x.qualifier}` : ""}</span>
                  <span className="text-[11px] text-ink-3">{x.fir}</span>
                  <span className="mono ml-auto text-[10.5px] text-ink-3">{fmtUtc(x.validFrom)} – {fmtUtc(x.validTo)}</span>
                </div>
                <div className="mono mt-1 text-[11px] text-ink-2">{x.baseFt != null ? `FL${Math.round(x.baseFt / 100)}` : "SFC"} – {x.topFt != null ? `FL${Math.round(x.topFt / 100)}` : "?"}</div>
                <pre className="mono mt-1 whitespace-pre-wrap text-[10.5px] text-ink-3">{x.raw}</pre>
              </li>
            ))}
          </ul>
        ))}
        {s.data && <div className="mt-2"><DataStamp source={s.data.source} time={s.data.fetchedAt} stale={s.data.stale} /></div>}
      </div>
      <div>
        <div className="label">PIREPs — turbulence & icing (last 3 h{bbox ? ", route area" : ""})</div>
        {p.loading && !p.data && <Spinner label="Loading PIREPs…" />}
        {p.error && <Notice kind="warn">PIREPs unavailable: {p.error}</Notice>}
        {p.data && (pireps.length === 0 ? <p className="text-[12px] text-ink-3">No turbulence/icing PIREPs in the feed for this area (PIREP coverage is mostly North America).</p> : (
          <div className="max-h-80 overflow-auto">
            <table className="tbl">
              <thead><tr><th>Time</th><th>Type</th><th>Alt</th><th>Turb</th><th>Icing</th><th>Report</th></tr></thead>
              <tbody>{pireps.map((r) => <tr key={r.id}><td className="mono whitespace-nowrap">{fmtUtc(r.observed, false)}</td><td className="mono">{r.aircraft}</td><td className="mono">{r.altitudeFt != null ? `FL${Math.round(r.altitudeFt / 100)}` : ""}</td><td className="text-warn">{r.turbulence}</td><td className="text-sky">{r.icing}</td><td className="mono text-[10.5px] text-ink-3">{r.raw}</td></tr>)}</tbody>
            </table>
          </div>
        ))}
        {p.data && <div className="mt-2"><DataStamp source={p.data.source} time={p.data.fetchedAt} stale={p.data.stale} /></div>}
      </div>
    </div>
  );
}
