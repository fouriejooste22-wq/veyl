"use client";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import type { PlanResult } from "@/lib/plan/types";
import { pointAlong, initialCourse, distanceNm } from "@/lib/calc/geo";
import { windTriangle } from "@/lib/calc/wind";
import { machToTas, isaTempC } from "@/lib/calc/atmosphere";
import type { UpperWindPoint } from "@/lib/weather/types";
import type { AircraftProfile } from "@/lib/aircraft/types";
import { DataStamp, Notice, Spinner, fmtDeg, fmtNum, cx, Badge } from "../ui";

export const FLIGHT_LEVELS = [50, 100, 150, 200, 250, 300, 350, 390, 410];

interface Sample { along: number; lat: number; lon: number; course: number; time: string }

function samplesFor(result: PlanResult, n = 16): Sample[] {
  const pts = result.route.points;
  const total = result.profile.totalDistNm;
  const out: Sample[] = [];
  const t0 = new Date(result.times.takeoff).getTime();
  for (let i = 0; i < n; i++) {
    const along = (total * i) / (n - 1);
    const { point, legIndex } = pointAlong(pts, along);
    const nxt = pts[Math.min(pts.length - 1, legIndex + 1)];
    const course = distanceNm(point, nxt) > 0.5 ? initialCourse(point, nxt) : initialCourse(pts[legIndex], nxt);
    // time from navlog interpolation
    const nl = result.profile.navlog;
    let tmin = 0;
    for (let k = 1; k < nl.length; k++) if (nl[k].cumDistNm >= along) { const a = nl[k - 1], b = nl[k]; tmin = a.cumTimeMin + ((along - a.cumDistNm) / Math.max(1e-6, b.cumDistNm - a.cumDistNm)) * (b.cumTimeMin - a.cumTimeMin); break; }
    out.push({ along, lat: point.lat, lon: point.lon, course, time: new Date(t0 + tmin * 60e3).toISOString() });
  }
  return out;
}

function tasAt(ac: AircraftProfile | null, fl: number, oat: number, fallback: number) {
  if (!ac) return fallback;
  if (ac.perf.cruiseMach) return machToTas(ac.perf.cruiseMach, oat);
  return ac.perf.cruiseTasKt ?? fallback;
}

export function RouteWinds({ result, aircraft, initialFl }: { result: PlanResult; aircraft: AircraftProfile | null; initialFl: number }) {
  const [fl, setFl] = useState(FLIGHT_LEVELS.includes(initialFl) ? initialFl : 350);
  const [data, setData] = useState<{ winds: UpperWindPoint[]; source: string; fetchedAt: string; stale: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cmp, setCmp] = useState<{ fl: number; comp: number; gs: number; isa: number; maxWind: number }[] | null>(null);
  const [cmpBusy, setCmpBusy] = useState(false);
  const samples = useMemo(() => samplesFor(result), [result]);
  const fallbackTas = result.profile.avgTasKt;

  useEffect(() => {
    let off = false;
    setLoading(true); setErr(null);
    api<{ winds: UpperWindPoint[]; source: string; fetchedAt: string; stale: boolean }>("/api/weather/winds", { json: { fl, points: samples.map((s) => ({ lat: s.lat, lon: s.lon, time: s.time })) } })
      .then((d) => { if (!off) setData(d); })
      .catch((e) => { if (!off) { setErr((e as Error).message); setData(null); } })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [fl, samples]);

  const rows = (data?.winds ?? []).map((w, i) => {
    const s = samples[i];
    const tas = tasAt(aircraft, fl, w.tempC, fallbackTas);
    const tri = windTriangle(s.course, tas, w.fromDeg, w.speedKt);
    return { ...s, w, tas, tri };
  });
  const avgComp = rows.length ? rows.reduce((a, r) => a + r.tri.alongTrackKt, 0) / rows.length : 0;
  const maxXw = rows.reduce((a, r) => Math.max(a, Math.abs(r.tri.crossTrackKt)), 0);
  const jet = rows.filter((r) => r.w.speedKt >= 80);

  const compare = async () => {
    setCmpBusy(true);
    try {
      const out = [];
      for (const f of FLIGHT_LEVELS) {
        if (aircraft?.specs.maxAltitudeFt.value != null && f * 100 > aircraft.specs.maxAltitudeFt.value) continue;
        const d = await api<{ winds: UpperWindPoint[] }>("/api/weather/winds", { json: { fl: f, points: samples.map((s) => ({ lat: s.lat, lon: s.lon, time: s.time })) } });
        const tris = d.winds.map((w, i) => windTriangle(samples[i].course, tasAt(aircraft, f, w.tempC, fallbackTas), w.fromDeg, w.speedKt));
        out.push({ fl: f, comp: tris.reduce((a, t) => a + t.alongTrackKt, 0) / tris.length, gs: tris.reduce((a, t) => a + t.groundSpeedKt, 0) / tris.length, isa: d.winds.reduce((a, w) => a + w.isaDevC, 0) / d.winds.length, maxWind: Math.max(...d.winds.map((w) => w.speedKt)) });
      }
      setCmp(out);
    } catch (e) { setErr((e as Error).message); } finally { setCmpBusy(false); }
  };

  // chart geometry
  const W = 760, H = 170, P = 28;
  const maxAlong = result.profile.totalDistNm || 1;
  const comps = rows.map((r) => r.tri.alongTrackKt);
  const span = Math.max(40, ...comps.map(Math.abs));
  const x = (a: number) => P + ((W - 2 * P) * a) / maxAlong;
  const y = (v: number) => H / 2 - ((H / 2 - 14) * v) / span;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {FLIGHT_LEVELS.map((f) => (
          <button key={f} onClick={() => setFl(f)} className={cx("chip cursor-pointer px-2 py-1 text-[11px]", f === fl ? "border-cyan/60 bg-cyan/15 text-cyan" : "border-line-2 text-ink-2 hover:text-ink")}>FL{String(f).padStart(3, "0")}</button>
        ))}
        <button className="btn ml-auto" onClick={compare} disabled={cmpBusy}>{cmpBusy ? <Spinner label="Comparing…" /> : "Compare all levels"}</button>
      </div>
      {loading && <Spinner label={`Loading winds at FL${fl}…`} />}
      {err && <Notice kind="error">Winds aloft unavailable: {err}. Nothing is estimated in their place.</Notice>}
      {data && rows.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            <Badge tone={avgComp < 0 ? "bad" : "good"}>Avg {avgComp < 0 ? "headwind" : "tailwind"} {fmtNum(Math.abs(avgComp))} kt</Badge>
            <Badge>Max crosswind {fmtNum(maxXw)} kt</Badge>
            <Badge>Avg ISA {(() => { const v = rows.reduce((a, r) => a + r.w.isaDevC, 0) / rows.length; return `${v >= 0 ? "+" : ""}${fmtNum(v)}`; })()} °C</Badge>
            {jet.length > 0 && <Badge tone="warn">Jet stream core ≥ 80 kt on {jet.length}/{rows.length} samples (max {fmtNum(Math.max(...jet.map((r) => r.w.speedKt)))} kt)</Badge>}
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-lg border border-line bg-bg-2">
            <line x1={P} x2={W - P} y1={H / 2} y2={H / 2} stroke="#3b5478" strokeDasharray="3 3" />
            <text x={4} y={H / 2 + 3} fill="#62758f" fontSize="9" fontFamily="monospace">0</text>
            <text x={W - P} y={y(span * 0.8) - 4} fill="#34d399" fontSize="9" textAnchor="end">TAILWIND</text>
            <text x={W - P} y={y(-span * 0.8) + 12} fill="#f87171" fontSize="9" textAnchor="end">HEADWIND</text>
            {[-1, 1].map((s) => <text key={s} x={4} y={y(s * span * 0.8) + 3} fill="#62758f" fontSize="9" fontFamily="monospace">{s > 0 ? "+" : "−"}{Math.round(span * 0.8)}</text>)}
            <path d={rows.map((r, i) => `${i ? "L" : "M"}${x(r.along)},${y(r.tri.alongTrackKt)}`).join(" ")} fill="none" stroke="#22d3ee" strokeWidth="2" />
            <path d={`M${x(rows[0].along)},${H / 2} ${rows.map((r) => `L${x(r.along)},${y(r.tri.alongTrackKt)}`).join(" ")} L${x(rows[rows.length - 1].along)},${H / 2} Z`} fill="#22d3ee" opacity="0.08" />
            {rows.map((r, i) => (
              <g key={i} transform={`translate(${x(r.along)},${H - 14})`}>
                <g transform={`rotate(${(r.w.fromDeg + 180) % 360})`}><line y1={6} y2={-6} stroke={r.w.speedKt >= 80 ? "#fbbf24" : "#9db0c8"} strokeWidth="1.4" /><path d="M0,-8 L-3,-3 L3,-3 Z" fill={r.w.speedKt >= 80 ? "#fbbf24" : "#9db0c8"} /></g>
              </g>
            ))}
            <text x={P} y={12} fill="#62758f" fontSize="9.5">Wind component along track (kt, + tail) · arrows: wind direction</text>
          </svg>
          <div className="overflow-auto">
            <table className="tbl">
              <thead><tr><th className="text-right">Dist</th><th>Position</th><th className="text-right">Track</th><th className="text-right">Wind</th><th className="text-right">OAT</th><th className="text-right">ISA dev</th><th className="text-right">Head/Tail</th><th className="text-right">X-wind</th><th className="text-right">TAS</th><th className="text-right">GS</th><th>Valid</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="mono text-right">{fmtNum(r.along)}</td>
                    <td className="mono text-[11px] text-ink-2">{r.lat.toFixed(2)}, {r.lon.toFixed(2)}</td>
                    <td className="mono text-right">{fmtDeg(r.course)}°T</td>
                    <td className={cx("mono text-right", r.w.speedKt >= 80 && "text-warn")}>{fmtDeg(r.w.fromDeg)}/{fmtNum(r.w.speedKt)}</td>
                    <td className="mono text-right">{fmtNum(r.w.tempC)}°</td>
                    <td className="mono text-right">{r.w.isaDevC >= 0 ? "+" : ""}{fmtNum(r.w.isaDevC)}</td>
                    <td className={cx("mono text-right", r.tri.alongTrackKt < 0 ? "text-bad" : "text-good")}>{r.tri.alongTrackKt < 0 ? "H" : "T"}{fmtNum(Math.abs(r.tri.alongTrackKt))}</td>
                    <td className="mono text-right">{r.tri.crossTrackKt >= 0 ? "R" : "L"}{fmtNum(Math.abs(r.tri.crossTrackKt))}</td>
                    <td className="mono text-right">{fmtNum(r.tas)}</td>
                    <td className="mono text-right">{fmtNum(r.tri.groundSpeedKt)}</td>
                    <td className="mono text-[11px] text-ink-3">{r.w.validTime.slice(5, 16).replace("T", " ")}Z</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DataStamp source={data.source} time={data.fetchedAt} stale={data.stale} />
          <p className="text-[10.5px] text-ink-3">Samples at estimated time over each point; vector-interpolated between pressure levels in ln(p) at the FL pressure altitude. ISA temperature at FL{fl}: {fmtNum(isaTempC(fl * 100), 1)} °C. Turbulence/icing: see SIGMETs & PIREPs.</p>
        </>
      )}
      {cmp && (
        <div className="overflow-auto">
          <div className="label mt-2">Level comparison (same samples & times)</div>
          <table className="tbl">
            <thead><tr><th>Level</th><th className="text-right">Avg comp</th><th className="text-right">Avg GS</th><th className="text-right">Avg ISA dev</th><th className="text-right">Max wind</th></tr></thead>
            <tbody>
              {cmp.map((c) => {
                const best = c.gs === Math.max(...cmp.map((x) => x.gs));
                return <tr key={c.fl} className={cx(best && "text-good")}><td className="mono">FL{String(c.fl).padStart(3, "0")}{best && " ★"}</td><td className="mono text-right">{c.comp >= 0 ? "+" : ""}{fmtNum(c.comp)}</td><td className="mono text-right">{fmtNum(c.gs)}</td><td className="mono text-right">{c.isa >= 0 ? "+" : ""}{fmtNum(c.isa)}</td><td className="mono text-right">{fmtNum(c.maxWind)}</td></tr>;
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[10.5px] text-ink-3">★ highest average ground speed. Fuel burn also depends on level — re-plan in the Flight Planner to compare fuel.</p>
        </div>
      )}
    </div>
  );
}
