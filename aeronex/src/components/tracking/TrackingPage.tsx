"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Radio, PenLine, PlaneTakeoff, PlaneLanding, RotateCcw, BookPlus, Copy } from "lucide-react";
import { useActivePlan } from "../shell/ActivePlan";
import { api, useApi } from "@/lib/client";
import type { TrackingState } from "@/lib/tracking";
import { projectOnRoute } from "@/lib/tracking";
import { pointAlong, intermediatePoint, initialCourse } from "@/lib/calc/geo";
import type { UserSettings } from "@/lib/settings";
import { Panel, Stat, Badge, Notice, Empty, Field, parseHhmm, fmtDur, fmtNum, fmtUtc, fmtDeg, ageMin, cx } from "../ui";
import { AeroMap } from "../map/AeroMap";

export function TrackingPage() {
  const { plan, aircraft } = useActivePlan();
  const t = useApi<{ tracking: TrackingState; bridgeToken: string | null }>("/api/tracking", { refreshMs: 4000 });
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const r = plan?.result;
  const tr = t.data?.tracking;
  const unit = st.data?.settings.massUnit ?? "kg";
  const k = unit === "lb" ? 2.2046226 : 1;

  const tele = tr?.telemetry;
  const teleAgeS = tele ? (Date.now() - new Date(tele.receivedAt).getTime()) / 1000 : null;
  const live = tele != null && teleAgeS != null && teleAgeS < 30;

  const state = useMemo(() => {
    if (!r || !tr) return null;
    const pts = r.route.points;
    const nl = r.profile.navlog;
    if (live && tele) {
      const proj = projectOnRoute(pts, tele);
      return { source: "LIVE" as const, along: proj.alongNm, xtk: proj.xtkNm, pos: { lat: tele.lat, lon: tele.lon }, track: tele.trackTrue, gs: tele.groundSpeedKt, alt: tele.altitudeFt, fuel: tele.fuelKg, at: tele.receivedAt };
    }
    if (tr.manual) {
      const m = tr.manual;
      const passed = nl[Math.min(m.passedIndex, nl.length - 1)];
      const gs = m.groundSpeedKt ?? (nl[m.passedIndex + 1]?.groundSpeedKt ?? r.profile.avgGroundSpeedKt);
      const elapsedMin = (Date.now() - new Date(m.at).getTime()) / 60e3;
      const along = Math.min(r.profile.totalDistNm, passed.cumDistNm + (gs * Math.max(0, elapsedMin)) / 60);
      const { point, legIndex } = pointAlong(pts, along);
      const burnRate = r.fuel.tripKg / Math.max(1, r.profile.timeMin);
      const fuel = m.fuelKg != null ? m.fuelKg - burnRate * Math.max(0, elapsedMin) : null;
      return { source: "MANUAL" as const, along, xtk: null, pos: point, track: initialCourse(point, pts[Math.min(pts.length - 1, legIndex + 1)]), gs, alt: m.altitudeFt, fuel, at: m.at };
    }
    if (tr.takeoff) {
      // dead-reckoning on the plan from the actual take-off time
      const el = (Date.now() - new Date(tr.takeoff).getTime()) / 60e3;
      let along = 0;
      for (let i = 1; i < nl.length; i++) { if (nl[i].cumTimeMin >= el) { const a = nl[i - 1], b = nl[i]; along = a.cumDistNm + ((el - a.cumTimeMin) / Math.max(1e-6, b.cumTimeMin - a.cumTimeMin)) * (b.cumDistNm - a.cumDistNm); break; } along = nl[i].cumDistNm; }
      const { point, legIndex } = pointAlong(pts, along);
      return { source: "PLAN" as const, along, xtk: null, pos: point, track: initialCourse(point, pts[Math.min(pts.length - 1, legIndex + 1)]), gs: null, alt: null, fuel: null, at: tr.takeoff };
    }
    return null;
  }, [r, tr, live, tele]);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    setBusy(true);
    try { await api("/api/tracking", { json: { action, ...extra } }); await t.reload(); } finally { setBusy(false); }
  };

  if (!plan) return <Empty title="No active flight">Activate a plan in the <Link href="/planner" className="text-cyan">Flight Planner</Link> to track it.</Empty>;
  if (!r) return <Notice kind="warn">The active plan has not been calculated yet.</Notice>;

  const nl = r.profile.navlog;
  const along = state?.along ?? 0;
  const remaining = Math.max(0, r.profile.totalDistNm - along);
  // ETA: remaining time from the plan's profile at the current along-track position, scaled by actual GS when known
  let planRemMin = 0;
  for (let i = 1; i < nl.length; i++) if (nl[i].cumDistNm >= along) { const a = nl[i - 1], b = nl[i]; const tAt = a.cumTimeMin + ((along - a.cumDistNm) / Math.max(1e-6, b.cumDistNm - a.cumDistNm)) * (b.cumTimeMin - a.cumTimeMin); planRemMin = r.profile.timeMin - tAt; break; }
  const remMin = state?.gs && state.gs > 60 && remaining > 50 ? (remaining / state.gs) * 60 : planRemMin;
  const eta = state ? new Date(Date.now() + remMin * 60e3).toISOString() : null;
  const planEta = r.times.landing;
  const diffMin = eta ? (new Date(eta).getTime() - new Date(planEta).getTime()) / 60e3 : null;
  const planFuelAt = r.fuel.takeoffKg - (r.profile.navlog.find((n) => n.cumDistNm >= along)?.cumFuelKg ?? r.fuel.tripKg);
  const nextIdx = nl.findIndex((n) => n.cumDistNm > along + 0.1);
  const planned = nextIdx > 0 ? nl[nextIdx] : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tr?.status === "ENROUTE" ? "cyan" : tr?.status === "ARRIVED" ? "good" : "muted"}>{tr?.status ?? "—"}</Badge>
        {state?.source === "LIVE" && <Badge tone="good"><Radio className="size-3" />LIVE SIM TELEMETRY · {Math.round(teleAgeS!)}s old{tele?.simulator ? ` · ${tele.simulator}` : ""}</Badge>}
        {state?.source === "MANUAL" && <Badge tone="warn"><PenLine className="size-3" />MANUAL ESTIMATE · last fix {ageMin(state.at)} min ago</Badge>}
        {state?.source === "PLAN" && <Badge tone="warn">PLANNED PROFILE FROM ACTUAL TAKE-OFF (estimate)</Badge>}
        {tele && !live && <Badge tone="muted">Telemetry stale ({Math.round((teleAgeS ?? 0) / 60)} min)</Badge>}
        <div className="ml-auto flex flex-wrap gap-2">
          <button className="btn" disabled={busy || !!tr?.offBlock} onClick={() => act("offblock")}>Off-block {tr?.offBlock && fmtUtc(tr.offBlock, false)}</button>
          <button className="btn" disabled={busy || !!tr?.takeoff} onClick={() => act("takeoff")}><PlaneTakeoff className="size-4" />Airborne {tr?.takeoff && fmtUtc(tr.takeoff, false)}</button>
          <button className="btn" disabled={busy || !tr?.takeoff || !!tr?.landing} onClick={() => act("landing")}><PlaneLanding className="size-4" />Landed {tr?.landing && fmtUtc(tr.landing, false)}</button>
          <button className="btn" disabled={busy || !!tr?.onBlock} onClick={() => act("onblock")}>On-block {tr?.onBlock && fmtUtc(tr.onBlock, false)}</button>
          <button className="btn-ghost" disabled={busy} onClick={() => confirm("Reset tracking for this flight?") && act("reset")}><RotateCcw className="size-4" />Reset</button>
        </div>
      </div>
      {msg && <Notice kind="ok">{msg}</Notice>}
      <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
        <Panel title={`${plan.input.departure} → ${plan.input.destination}`} bodyClass="p-0">
          <AeroMap className="h-[480px] w-full rounded-b-xl" route={r.route.points} fitKey={plan.id} aircraft={state ? { lat: state.pos.lat, lon: state.pos.lon, track: state.track, live: state.source === "LIVE" } : null} basemap={st.data?.settings.mapBasemap} />
          <div className="px-4 pb-4 pt-3">
            <div className="flex justify-between text-[11px] text-ink-3"><span className="mono">{plan.input.departure}</span><span className="mono">{fmtNum(along)} / {fmtNum(r.profile.totalDistNm)} NM</span><span className="mono">{plan.input.destination}</span></div>
            <div className="relative mt-1 h-2 rounded-full bg-line">
              <div className="h-2 rounded-full bg-gradient-to-r from-cyan to-magenta" style={{ width: `${Math.min(100, (along / Math.max(1, r.profile.totalDistNm)) * 100)}%` }} />
              {nl.slice(1, -1).map((n, i) => <span key={i} className="absolute top-[-2px] h-3 w-px bg-ink-3" style={{ left: `${(n.cumDistNm / r.profile.totalDistNm) * 100}%` }} title={n.ident} />)}
            </div>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Progress">
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Distance flown" value={fmtNum(along)} unit="NM" />
              <Stat label="Distance remaining" value={fmtNum(remaining)} unit="NM" tone="cyan" />
              <Stat label="Estimated arrival" value={eta ? fmtUtc(eta, false) : "—"} sub={diffMin != null ? `${diffMin >= 0 ? "+" : ""}${Math.round(diffMin)} min vs plan` : undefined} tone={diffMin != null && diffMin > 10 ? "warn" : undefined} />
              <Stat label="Planned arrival" value={fmtUtc(planEta, false)} sub={`Time remaining ${fmtDur(remMin)}`} />
              <Stat label="Ground speed" value={state?.gs != null ? fmtNum(state.gs) : "—"} unit="kt" sub={planned ? `Plan ${fmtNum(planned.groundSpeedKt)} kt` : undefined} />
              <Stat label="Track" value={state?.track != null ? `${fmtDeg(state.track)}°T` : "—"} sub={state?.xtk != null ? `XTK ${fmtNum(state.xtk, 1)} NM` : undefined} tone={state?.xtk != null && state.xtk > 5 ? "warn" : undefined} />
              <Stat label="Altitude" value={state?.alt != null ? (state.alt >= 18000 ? `FL${Math.round(state.alt / 100)}` : fmtNum(state.alt)) : "—"} sub={`Planned FL${plan.input.cruiseFl}`} />
              <Stat label="Fuel remaining" value={state?.fuel != null ? fmtNum(state.fuel * k) : "—"} unit={unit} sub={`Plan here ${fmtNum(planFuelAt * k)} ${unit}${state?.source !== "LIVE" && state?.fuel != null ? " · estimate" : ""}`} tone={state?.fuel != null && state.fuel < planFuelAt * 0.95 ? "warn" : undefined} />
            </div>
            {planned && <div className="mt-3 rounded-md border border-line bg-bg-2 px-3 py-2 text-[12px]">Next: <b className="mono text-magenta">{planned.ident}</b> in {fmtNum(planned.cumDistNm - along)} NM · planned FOB {fmtNum((r.fuel.takeoffKg - planned.cumFuelKg) * k)} {unit}</div>}
          </Panel>
          <ManualFix result={r} onSave={async (m) => { await act("manual", { manual: m }); setMsg("Position report recorded (manual estimate)."); }} unit={unit} />
          {tr?.status === "ARRIVED" && <LogFlight planId={plan.id} />}
        </div>
      </div>
      <SimLinkPanel token={t.data?.bridgeToken ?? null} />
    </div>
  );
}

function ManualFix({ result, onSave, unit }: { result: NonNullable<ReturnType<typeof useActivePlan>["plan"]>["result"] & object; onSave: (m: TrackingState["manual"]) => Promise<void>; unit: string }) {
  const nl = result.profile.navlog;
  const [idx, setIdx] = useState(1);
  const now = new Date();
  const [time, setTime] = useState(`${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`);
  const [fuel, setFuel] = useState("");
  const [gs, setGs] = useState("");
  const [alt, setAlt] = useState("");
  const k = unit === "lb" ? 2.2046226 : 1;
  const save = () => {
    const hm = parseHhmm(time); if (!hm) return;
    const d = new Date(); const [h, m] = hm.split(":").map(Number); d.setUTCHours(h, m, 0, 0);
    if (d.getTime() - Date.now() > 3600e3) d.setUTCDate(d.getUTCDate() - 1);
    onSave({ passedIndex: idx, at: d.toISOString(), fuelKg: fuel ? Number(fuel) / k : null, groundSpeedKt: gs ? Number(gs) : null, altitudeFt: alt ? Number(alt) : null });
  };
  return (
    <Panel title="Manual position report">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Waypoint passed">
          <select className="input-mono" value={idx} onChange={(e) => setIdx(Number(e.target.value))}>{nl.map((n, i) => i > 0 && <option key={i} value={i}>{n.ident} ({fmtNum(n.cumDistNm)} NM)</option>)}</select>
        </Field>
        <Field label="Time over (UTC, HHMM)"><input className={cx("input-mono", !parseHhmm(time) && "border-bad")} inputMode="numeric" maxLength={5} value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <Field label={`Fuel on board (${unit})`}><input className="input-mono" inputMode="numeric" value={fuel} onChange={(e) => setFuel(e.target.value)} placeholder={fmtNum((result.fuel.takeoffKg - nl[idx].cumFuelKg) * k)} /></Field>
        <Field label="Ground speed kt"><input className="input-mono" inputMode="numeric" value={gs} onChange={(e) => setGs(e.target.value)} placeholder={fmtNum(nl[idx].groundSpeedKt)} /></Field>
        <Field label="Altitude ft"><input className="input-mono" inputMode="numeric" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder={fmtNum(nl[idx].altitudeFt)} /></Field>
        <div className="flex items-end"><button className="btn-primary w-full" onClick={save}>Report position</button></div>
      </div>
      <p className="mt-2 text-[10.5px] text-ink-3">Between reports, position and fuel are dead-reckoned from your reported ground speed and the plan's average burn — shown as MANUAL ESTIMATE.</p>
    </Panel>
  );
}

function LogFlight({ planId }: { planId: string }) {
  const [done, setDone] = useState<string | null>(null);
  return (
    <Panel title="Flight complete">
      {done ? <Notice kind="ok">Logged. <Link href="/history" className="text-cyan underline">Open logbook</Link></Notice> : (
        <button className="btn-primary w-full" onClick={async () => { const r = await api<{ entry: { id: string } }>("/api/logbook/from-plan", { json: { planId } }); setDone(r.entry.id); }}><BookPlus className="size-4" />Add to simulator logbook</button>
      )}
    </Panel>
  );
}

function SimLinkPanel({ token }: { token: string | null }) {
  const [show, setShow] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <Panel title="Simulator connection" right={<Link href="/settings#simulator" className="text-[11.5px] text-cyan">MSFS 2024 guide →</Link>}>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="text-[12.5px]">
          <div className="mb-1 font-semibold">PC (MSFS 2020/2024)</div>
          <p className="text-ink-2">Run the reference SimConnect bridge (<span className="mono">aeronex/bridge/simconnect_bridge.py</span>) on the simulator PC. It posts position, altitude, ground speed, track and fuel to AERONEX every few seconds. Data received this way is labelled <b className="text-good">LIVE SIM TELEMETRY</b>.</p>
        </div>
        <div className="text-[12.5px]">
          <div className="mb-1 font-semibold">Xbox / PlayStation 5</div>
          <p className="text-ink-2">Consoles do not expose SimConnect or any supported external telemetry API, so AERONEX cannot read live data from them. Use manual position reports — everything shown is then labelled <b className="text-warn">MANUAL ESTIMATE</b>.</p>
        </div>
        <div className="text-[12.5px]">
          <div className="mb-1 font-semibold">Bridge credentials</div>
          <div className="mono break-all rounded bg-bg-2 px-2 py-1 text-[11px]">URL {origin}/api/tracking/telemetry</div>
          <div className="mt-1 flex items-center gap-1"><div className="mono min-w-0 flex-1 truncate rounded bg-bg-2 px-2 py-1 text-[11px]">{show ? token ?? "—" : "••••••••••••••••••••"}</div>
            <button className="btn-ghost" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
            {token && <button className="btn-ghost" onClick={() => navigator.clipboard.writeText(token)} aria-label="Copy token"><Copy className="size-3.5" /></button>}
          </div>
          <p className="mt-1 text-[10.5px] text-ink-3">Keep this token private; rotate it in Settings.</p>
        </div>
      </div>
    </Panel>
  );
}
