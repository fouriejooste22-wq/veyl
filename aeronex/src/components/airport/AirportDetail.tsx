"use client";
import { useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useApi } from "@/lib/client";
import type { Metar } from "@/lib/weather/types";
import { runwayWindComponents } from "@/lib/calc/wind";
import { formatLatLon } from "@/lib/calc/geo";
import { describeAltitude } from "@/lib/navdata/xplane";
import { Panel, Badge, Notice, Spinner, Empty, Stat, DataStamp, fmtNum, fmtDeg, cx } from "../ui";
import { StationWeather } from "../wx/StationWeather";
import { AeroMap, DEFAULT_LAYERS } from "../map/AeroMap";
import { NotamList } from "../notam/NotamList";

interface Rwy { length_ft: number | null; width_ft: number | null; surface: string; lighted: number; closed: number; le_ident: string; he_ident: string; le_heading_true: number | null; he_heading_true: number | null; le_elev_ft: number | null; he_elev_ft: number | null; le_displaced_ft: number | null; he_displaced_ft: number | null; le_lat: number | null; le_lon: number | null; he_lat: number | null; he_lon: number | null }
interface Detail {
  airport: { icao: string; iata: string | null; name: string; type: string; lat: number; lon: number; elev_ft: number | null; city: string; country: string; countryName: string; regionName: string; tz: string | null; scheduled: number; home_link: string | null; wikipedia: string | null; local_code: string | null; magVar: number | null };
  runways: Rwy[]; frequencies: { type: string; description: string; mhz: number }[];
  navaids: { ident: string; kind: string; name: string; freq: string | null; channel: string | null; lat: number; lon: number; source: string }[];
  procedures: { kind: string; name: string; type?: string; runways: string[]; transitions: string[] }[];
  source: string;
}

const SURF: Record<string, string> = { ASP: "Asphalt", CON: "Concrete", GRS: "Grass", GRE: "Gravel", TURF: "Turf", DIRT: "Dirt", WATER: "Water" };

/** Heading from threshold coordinates when OurAirports has no heading. */
function hdg(r: Rwy, end: "le" | "he"): number | null {
  const h = end === "le" ? r.le_heading_true : r.he_heading_true;
  if (h != null) return h;
  const n = Number((end === "le" ? r.le_ident : r.he_ident)?.replace(/\D/g, ""));
  return n ? n * 10 : null; // runway number ×10 is magnetic — flagged in UI
}

export function AirportDetail({ icao }: { icao: string }) {
  const d = useApi<Detail>(`/api/airports/${icao}`);
  const m = useApi<{ metars: Metar[]; fetchedAt: string; source: string }>(`/api/weather/metar?ids=${icao}`);
  const [proc, setProc] = useState<{ kind: string; name: string } | null>(null);
  if (d.loading) return <Spinner label="Loading airport…" />;
  if (d.error || !d.data) return <Notice kind="error">{d.error ?? "Not found"}</Notice>;
  const { airport: a, runways, frequencies, navaids, procedures } = d.data;
  const metar = m.data?.metars[0];
  const localTime = a.tz ? new Date().toLocaleTimeString("en-GB", { timeZone: a.tz, hour: "2-digit", minute: "2-digit" }) : null;
  const ends = runways.filter((r) => !r.closed).flatMap((r) => (["le", "he"] as const).map((e) => ({ r, e, ident: e === "le" ? r.le_ident : r.he_ident, h: hdg(r, e), fromNumber: (e === "le" ? r.le_heading_true : r.he_heading_true) == null })));
  const windDir = typeof metar?.windDir === "number" ? metar.windDir : null;
  const comps = ends.map((x) => ({ ...x, c: windDir != null && metar?.windKt != null && x.h != null ? runwayWindComponents(x.h, windDir, metar.windKt) : null }));
  const best = comps.filter((x) => x.c).sort((p, q) => q.c!.headwindKt - p.c!.headwindKt)[0];
  return (
    <div className="space-y-4">
      <div className="panel overflow-hidden">
        <div className="grid lg:grid-cols-[1fr_420px]">
          <div className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono text-[28px] font-bold leading-none text-cyan">{a.icao}</span>
              {a.iata && <span className="mono text-[18px] text-ink-2">/ {a.iata}</span>}
              <Badge tone={a.type === "large_airport" ? "cyan" : "default"}>{a.type.replace("_", " ")}</Badge>
              {a.scheduled ? <Badge tone="good">Scheduled service</Badge> : null}
            </div>
            <h2 className="mt-2 text-[18px] font-semibold">{a.name}</h2>
            <p className="text-[12.5px] text-ink-3">{[a.city, a.regionName, a.countryName].filter(Boolean).join(" · ")}</p>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Elevation" value={fmtNum(a.elev_ft)} unit="ft" sub={a.elev_ft != null ? `${fmtNum(a.elev_ft * 0.3048)} m` : undefined} />
              <Stat label="Position" value={<span className="text-[13px]">{formatLatLon(a)}</span>} />
              <Stat label="Mag. variation" value={a.magVar != null ? `${Math.abs(a.magVar).toFixed(1)}°${a.magVar < 0 ? "W" : "E"}` : "—"} sub="WMM2025" />
              <Stat label="Local time" value={localTime ?? "—"} sub={a.tz ?? "time zone unknown"} />
            </div>
            <div className="mt-4 flex flex-wrap gap-3 text-[12px]">
              {a.home_link && <a className="inline-flex items-center gap-1 text-cyan hover:underline" href={a.home_link} target="_blank" rel="noreferrer">Airport website <ExternalLink className="size-3" /></a>}
              {a.wikipedia && <a className="inline-flex items-center gap-1 text-cyan hover:underline" href={a.wikipedia} target="_blank" rel="noreferrer">Wikipedia <ExternalLink className="size-3" /></a>}
              <Link className="text-cyan hover:underline" href={`/notams?icao=${a.icao}`}>NOTAM Centre →</Link>
            </div>
          </div>
          <div className="h-[260px] border-t border-line lg:h-auto lg:border-l lg:border-t-0">
            <AeroMap className="h-full w-full" center={[a.lon, a.lat]} zoom={11} layers={{ ...DEFAULT_LAYERS, airports: true, navaids: true }} route={null} />
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
        <Panel title={`Runways (${runways.length})`} right={metar ? <span className="text-[11px] text-ink-3">Components from METAR wind (true)</span> : null}>
          {runways.length === 0 ? <Empty title="No runway data" /> : (
            <div className="overflow-auto">
              <table className="tbl">
                <thead><tr><th>Runway</th><th className="text-right">Length × width</th><th>Surface</th><th className="text-right">Hdg °T</th><th className="text-right">Thr elev</th><th className="text-right">Displ.</th><th className="text-right">Head/Tail</th><th className="text-right">X-wind</th></tr></thead>
                <tbody>
                  {runways.flatMap((r, i) => (["le", "he"] as const).map((e) => {
                    const ident = e === "le" ? r.le_ident : r.he_ident;
                    const c = comps.find((x) => x.r === r && x.e === e);
                    return (
                      <tr key={`${i}${e}`} className={cx(r.closed ? "text-ink-3 line-through" : "", best && best.r === r && best.e === e && "bg-good/5")}>
                        <td className="mono font-semibold">{ident}{best && best.r === r && best.e === e && <span className="ml-1 text-[10px] text-good">★ best wind</span>}</td>
                        <td className="mono text-right">{e === "le" ? `${fmtNum(r.length_ft)} × ${fmtNum(r.width_ft)} ft` : ""}</td>
                        <td>{e === "le" ? `${SURF[r.surface?.toUpperCase()] ?? r.surface ?? "—"}${r.lighted ? " · lit" : ""}${r.closed ? " · CLOSED" : ""}` : ""}</td>
                        <td className="mono text-right">{c?.h != null ? fmtDeg(c.h) : "—"}{c?.fromNumber && <span title="Estimated from runway number (magnetic)" className="text-warn">*</span>}</td>
                        <td className="mono text-right">{fmtNum(e === "le" ? r.le_elev_ft : r.he_elev_ft)}</td>
                        <td className="mono text-right">{fmtNum(e === "le" ? r.le_displaced_ft : r.he_displaced_ft) === "—" ? "" : fmtNum(e === "le" ? r.le_displaced_ft : r.he_displaced_ft)}</td>
                        <td className={cx("mono text-right", c?.c && (c.c.headwindKt < 0 ? "text-bad" : "text-good"))}>{c?.c ? `${c.c.headwindKt < 0 ? "T" : "H"}${fmtNum(Math.abs(c.c.headwindKt))}` : "—"}</td>
                        <td className={cx("mono text-right", c?.c && Math.abs(c.c.crosswindKt) > 20 && "text-warn")}>{c?.c ? `${c.c.crosswindKt >= 0 ? "R" : "L"}${fmtNum(Math.abs(c.c.crosswindKt))}` : "—"}</td>
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
              {metar?.windDir === "VRB" && <p className="mt-2 text-[11px] text-ink-3">Wind variable — components not computed.</p>}
              <p className="mt-2 text-[10.5px] text-ink-3">* heading estimated from runway designator. Gusts not included in components.</p>
            </div>
          )}
        </Panel>
        <Panel title="Live weather"><StationWeather ids={[a.icao]} /></Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={`Frequencies (${frequencies.length})`}>
          {frequencies.length ? (
            <table className="tbl"><tbody>{frequencies.map((f, i) => <tr key={i}><td className="mono font-semibold text-ink-2">{f.type}</td><td className="text-ink-3">{f.description}</td><td className="mono text-right text-cyan">{f.mhz?.toFixed(3)}</td></tr>)}</tbody></table>
          ) : <Empty title="No frequencies on file" />}
        </Panel>
        <Panel title="Navigation facilities nearby">
          {navaids.length ? (
            <table className="tbl"><tbody>{navaids.map((n, i) => <tr key={i}><td className="mono font-semibold">{n.ident}</td><td className="text-ink-2">{n.kind}</td><td className="truncate text-ink-3">{n.name}</td><td className="mono text-right text-cyan">{n.freq}{n.freq && (n.kind.includes("NDB") ? " kHz" : "")}</td></tr>)}</tbody></table>
          ) : <Empty title="No navaids within ~35 NM" />}
        </Panel>
        <Panel title={`Procedures (${procedures.length})`}>
          {procedures.length === 0 ? (
            <Empty title="No procedure data">SIDs, STARs and approaches come from AIRAC data you import (Settings → Navigation data). AERONEX never invents procedures.</Empty>
          ) : (
            <div className="space-y-3">
              {(["SID", "STAR", "APPCH"] as const).map((k) => {
                const list = procedures.filter((p) => p.kind === k);
                if (!list.length) return null;
                return (
                  <div key={k}>
                    <div className="label">{k === "APPCH" ? "Approaches" : k + "s"}</div>
                    <div className="flex flex-wrap gap-1">{list.map((p) => <button key={p.name} onClick={() => setProc({ kind: k, name: p.name })} className={cx("chip cursor-pointer", proc?.name === p.name && proc.kind === k ? "border-cyan/60 text-cyan" : "border-line-2 text-ink-2 hover:text-ink")}>{p.name}{p.type ? ` ${p.type}` : ""}</button>)}</div>
                  </div>
                );
              })}
              {proc && <ProcLegs icao={a.icao} kind={proc.kind} name={proc.name} />}
            </div>
          )}
        </Panel>
      </div>
      <Panel title="NOTAMs"><NotamList ids={[a.icao]} /></Panel>
      <DataStamp source={d.data.source} />
    </div>
  );
}

function ProcLegs({ icao, kind, name }: { icao: string; kind: string; name: string }) {
  const r = useApi<{ legs: { transition: string; seq: number; fix: string | null; path_term: string; alt_desc: string; alt1: string; alt2: string; speed: string; course: string }[] }>(`/api/airports/${icao}/procedure?kind=${kind}&name=${encodeURIComponent(name)}`);
  if (r.loading) return <Spinner />;
  return (
    <div className="max-h-72 overflow-auto rounded border border-line">
      <table className="tbl">
        <thead><tr><th>Trans</th><th>Fix</th><th>Leg</th><th>Constraint</th></tr></thead>
        <tbody>{r.data?.legs.map((l, i) => <tr key={i}><td className="mono text-ink-3">{l.transition.trim() || "—"}</td><td className="mono font-semibold">{l.fix ?? ""}</td><td className="mono">{l.path_term}{l.course ? ` ${Number(l.course) / 10}°` : ""}</td><td className="mono text-warn">{describeAltitude(l.alt_desc, l.alt1, l.alt2)}{l.speed ? ` · ${Number(l.speed)} kt` : ""}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
