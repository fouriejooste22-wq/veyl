"use client";
import { useState } from "react";
import { Layers } from "lucide-react";
import { AeroMap, DEFAULT_LAYERS, type MapLayers, type MapStatus } from "./AeroMap";
import { useActivePlan } from "../shell/ActivePlan";
import { useApi } from "@/lib/client";
import type { StatusDTO } from "@/lib/dto";
import type { UserSettings } from "@/lib/settings";
import { DataStamp, Notice, Spinner, cx, fmtNum, fmtDur } from "../ui";
import { FLIGHT_LEVELS } from "../wx/RouteWinds";

const LABELS: Record<keyof MapLayers, string> = { airports: "Airports", navaids: "VOR / NDB / DME", fixes: "Waypoints", airways: "Airways", sigmets: "SIGMET / AIRMET", winds: "Winds aloft", radar: "Precip. radar", routeLabels: "Route labels" };

export function MapPage() {
  const { plan } = useActivePlan();
  const st = useApi<StatusDTO>("/api/status");
  const set = useApi<{ settings: UserSettings }>("/api/settings");
  const hasNav = !!st.data?.nav.navdata;
  const [layers, setLayers] = useState<MapLayers>(DEFAULT_LAYERS);
  const [fl, setFl] = useState(350);
  const [status, setStatus] = useState<MapStatus | null>(null);
  const [open, setOpen] = useState(true);
  const r = plan?.result;
  return (
    <div className="relative h-[calc(100vh-88px)] min-h-[520px] overflow-hidden rounded-xl border border-line">
      {set.data && <AeroMap className="absolute inset-0" layers={layers} windFl={fl} route={r?.route.points} alternate={r?.alternate?.route.points} fitKey={plan?.id} basemap={set.data.settings.mapBasemap} onStatus={setStatus} />}
      <div className="absolute left-3 top-3 z-10 w-[250px] max-w-[calc(100%-24px)]">
        <div className="panel bg-panel/95 backdrop-blur">
          <button className="panel-h w-full" onClick={() => setOpen(!open)}><span className="panel-t flex items-center gap-2"><Layers className="size-3.5" />Layers</span><span className="text-ink-3">{open ? "−" : "+"}</span></button>
          {open && (
            <div className="space-y-1 p-3">
              {(Object.keys(LABELS) as (keyof MapLayers)[]).map((k) => {
                const disabled = (k === "fixes" || k === "airways") && !hasNav;
                return (
                  <label key={k} className={cx("flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-[12.5px] hover:bg-white/5", disabled && "cursor-not-allowed opacity-45")} title={disabled ? "Requires imported AIRAC nav data (Settings)" : undefined}>
                    <input type="checkbox" className="accent-cyan-400" checked={layers[k] && !disabled} disabled={disabled} onChange={() => setLayers((l) => ({ ...l, [k]: !l[k] }))} />
                    {LABELS[k]}
                    {k === "fixes" && <span className="ml-auto text-[10px] text-ink-3">zoom ≥ 7</span>}
                  </label>
                );
              })}
              {layers.winds && (
                <select className="input-mono mt-1 py-1" value={fl} onChange={(e) => setFl(Number(e.target.value))}>{FLIGHT_LEVELS.map((f) => <option key={f} value={f}>Winds FL{String(f).padStart(3, "0")}</option>)}</select>
              )}
              {!hasNav && st.data && <p className="pt-1 text-[10.5px] leading-snug text-ink-3">Waypoints & airways need imported AIRAC data. Navaids shown are from OurAirports.</p>}
            </div>
          )}
        </div>
        {status && (status.loading || status.errors.length > 0) && (
          <div className="mt-2 space-y-1">
            {status.loading && <div className="panel px-3 py-1.5"><Spinner label="Loading…" /></div>}
            {status.errors.map((e) => <Notice key={e} kind="warn" className="bg-panel/95">{e}</Notice>)}
          </div>
        )}
      </div>
      {r && plan && (
        <div className="panel absolute bottom-3 right-3 z-10 w-[300px] bg-panel/95 p-3 backdrop-blur">
          <div className="mono text-[13px] font-semibold"><span className="text-magenta">━</span> {plan.input.departure} → {plan.input.destination} {plan.input.alternate && <span className="text-cyan">┅ {plan.input.alternate}</span>}</div>
          <div className="mono mt-1 text-[11.5px] text-ink-2">{fmtNum(r.profile.totalDistNm)} NM · {fmtDur(r.profile.timeMin)} · FL{plan.input.cruiseFl} · {r.route.points.length} pts</div>
          <div className="mono mt-1 line-clamp-2 text-[10.5px] text-ink-3">{r.route.routeString}</div>
        </div>
      )}
      {status?.stamps.length ? (
        <div className="absolute bottom-8 left-3 z-10 max-w-[60%] space-y-0.5 rounded bg-bg/80 px-2 py-1">{status.stamps.map((s) => <DataStamp key={s.label} source={`${s.label}: ${s.source}`} time={s.time} label="Valid" />)}</div>
      ) : null}
    </div>
  );
}
