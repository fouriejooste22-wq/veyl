"use client";
import { useState } from "react";
import { windTriangle, runwayWindComponents } from "@/lib/calc/wind";
import { casToTas, isaTempC, machToTas, tasToMach, pressureAtAltitude, pressureAltitude, densityAltitude, tasToCas } from "@/lib/calc/atmosphere";
import { Panel, Field, fmtNum, fmtDeg } from "../ui";

const N = ({ v, on }: { v: number; on: (n: number) => void }) => <input className="input-mono" inputMode="decimal" value={Number.isFinite(v) ? v : ""} onChange={(e) => on(Number(e.target.value))} />;
const Out = ({ l, v }: { l: string; v: string }) => <><dt>{l}</dt><dd>{v}</dd></>;

export function Calculators() {
  const [w, setW] = useState({ crs: 90, tas: 450, wd: 270, ws: 50 });
  const wt = windTriangle(w.crs, w.tas, w.wd, w.ws);
  const [s, setS] = useState({ alt: 35000, isa: 0, mach: 0.78, cas: 280 });
  const oat = isaTempC(s.alt) + s.isa;
  const [rw, setRw] = useState({ hdg: 30, wd: 60, ws: 20, g: 0 });
  const rc = runwayWindComponents(rw.hdg, rw.wd, rw.ws);
  const rg = runwayWindComponents(rw.hdg, rw.wd, rw.g || rw.ws);
  const [d, setD] = useState({ from: 37000, to: 3000, gs: 420, ratio: 3 });
  const todNm = ((d.from - d.to) / 1000) * d.ratio;
  const [a, setA] = useState({ elev: 5558, qnh: 1020, oat: 28 });
  const pa = pressureAltitude(a.elev, a.qnh);
  const da = densityAltitude(pa, a.oat);
  const [f, setF] = useState({ l: 1000, dens: 0.8 });
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      <Panel title="Wind triangle">
        <div className="grid grid-cols-4 gap-2">
          <Field label="Course °T"><N v={w.crs} on={(n) => setW({ ...w, crs: n })} /></Field>
          <Field label="TAS kt"><N v={w.tas} on={(n) => setW({ ...w, tas: n })} /></Field>
          <Field label="Wind from"><N v={w.wd} on={(n) => setW({ ...w, wd: n })} /></Field>
          <Field label="Wind kt"><N v={w.ws} on={(n) => setW({ ...w, ws: n })} /></Field>
        </div>
        <dl className="kv mt-3"><Out l="Heading" v={`${fmtDeg(wt.headingTrue)}°T`} /><Out l="WCA" v={`${wt.wcaDeg >= 0 ? "R" : "L"}${Math.abs(wt.wcaDeg).toFixed(1)}°`} /><Out l="Ground speed" v={`${fmtNum(wt.groundSpeedKt)} kt`} /><Out l={wt.alongTrackKt >= 0 ? "Tailwind" : "Headwind"} v={`${fmtNum(Math.abs(wt.alongTrackKt))} kt`} /><Out l="Crosswind" v={`${wt.crossTrackKt >= 0 ? "from right" : "from left"} ${fmtNum(Math.abs(wt.crossTrackKt))} kt`} /></dl>
      </Panel>
      <Panel title="Airspeed & ISA">
        <div className="grid grid-cols-4 gap-2">
          <Field label="Press. alt ft"><N v={s.alt} on={(n) => setS({ ...s, alt: n })} /></Field>
          <Field label="ISA dev °C"><N v={s.isa} on={(n) => setS({ ...s, isa: n })} /></Field>
          <Field label="Mach"><N v={s.mach} on={(n) => setS({ ...s, mach: n })} /></Field>
          <Field label="CAS kt"><N v={s.cas} on={(n) => setS({ ...s, cas: n })} /></Field>
        </div>
        <dl className="kv mt-3">
          <Out l="OAT / ISA" v={`${fmtNum(oat, 1)} °C / ${fmtNum(isaTempC(s.alt), 1)} °C`} />
          <Out l="Static pressure" v={`${fmtNum(pressureAtAltitude(s.alt), 1)} hPa`} />
          <Out l={`M${s.mach} → TAS`} v={`${fmtNum(machToTas(s.mach, oat))} kt (CAS ${fmtNum(tasToCas(machToTas(s.mach, oat), s.alt, oat))})`} />
          <Out l={`${s.cas} KCAS → TAS`} v={`${fmtNum(casToTas(s.cas, s.alt, oat))} kt (M${tasToMach(casToTas(s.cas, s.alt, oat), oat).toFixed(3)})`} />
        </dl>
      </Panel>
      <Panel title="Runway wind components">
        <div className="grid grid-cols-4 gap-2">
          <Field label="Rwy hdg"><N v={rw.hdg} on={(n) => setRw({ ...rw, hdg: n })} /></Field>
          <Field label="Wind from"><N v={rw.wd} on={(n) => setRw({ ...rw, wd: n })} /></Field>
          <Field label="Wind kt"><N v={rw.ws} on={(n) => setRw({ ...rw, ws: n })} /></Field>
          <Field label="Gust kt"><N v={rw.g} on={(n) => setRw({ ...rw, g: n })} /></Field>
        </div>
        <dl className="kv mt-3"><Out l={rc.headwindKt >= 0 ? "Headwind" : "Tailwind"} v={`${fmtNum(Math.abs(rc.headwindKt), 1)} kt`} /><Out l="Crosswind" v={`${fmtNum(Math.abs(rc.crosswindKt), 1)} kt from ${rc.crosswindKt >= 0 ? "right" : "left"}`} />{rw.g > 0 && <Out l="Gust crosswind" v={`${fmtNum(Math.abs(rg.crosswindKt), 1)} kt`} />}</dl>
        <p className="mt-2 text-[10.5px] text-ink-3">Use the same reference (true or magnetic) for runway heading and wind. METAR winds are true; ATIS/tower winds are magnetic.</p>
      </Panel>
      <Panel title="Descent planning">
        <div className="grid grid-cols-4 gap-2">
          <Field label="From ft"><N v={d.from} on={(n) => setD({ ...d, from: n })} /></Field>
          <Field label="To ft"><N v={d.to} on={(n) => setD({ ...d, to: n })} /></Field>
          <Field label="GS kt"><N v={d.gs} on={(n) => setD({ ...d, gs: n })} /></Field>
          <Field label="NM / 1000 ft"><N v={d.ratio} on={(n) => setD({ ...d, ratio: n })} /></Field>
        </div>
        <dl className="kv mt-3"><Out l="TOD distance" v={`${fmtNum(todNm)} NM`} /><Out l="Required V/S" v={`${fmtNum((d.gs / 60) * (1000 / d.ratio))} fpm`} /><Out l="Path angle" v={`${((Math.atan(1000 / (d.ratio * 6076)) * 180) / Math.PI).toFixed(2)}°`} /><Out l="Time" v={`${fmtNum((todNm / Math.max(1, d.gs)) * 60, 1)} min`} /></dl>
      </Panel>
      <Panel title="Pressure & density altitude">
        <div className="grid grid-cols-3 gap-2">
          <Field label="Elevation ft"><N v={a.elev} on={(n) => setA({ ...a, elev: n })} /></Field>
          <Field label="QNH hPa"><N v={a.qnh} on={(n) => setA({ ...a, qnh: n })} /></Field>
          <Field label="OAT °C"><N v={a.oat} on={(n) => setA({ ...a, oat: n })} /></Field>
        </div>
        <dl className="kv mt-3"><Out l="Pressure altitude" v={`${fmtNum(pa)} ft`} /><Out l="ISA temperature" v={`${fmtNum(isaTempC(pa), 1)} °C (ISA${a.oat - isaTempC(pa) >= 0 ? "+" : ""}${fmtNum(a.oat - isaTempC(pa))})`} /><Out l="Density altitude" v={`${fmtNum(da)} ft`} /><Out l="QNH (inHg)" v={(a.qnh * 0.02953).toFixed(2)} /></dl>
      </Panel>
      <Panel title="Fuel volume ↔ mass">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Litres"><N v={f.l} on={(n) => setF({ ...f, l: n })} /></Field>
          <Field label="Density kg/L"><N v={f.dens} on={(n) => setF({ ...f, dens: n })} /></Field>
        </div>
        <dl className="kv mt-3"><Out l="Mass" v={`${fmtNum(f.l * f.dens)} kg / ${fmtNum(f.l * f.dens * 2.20462)} lb`} /><Out l="US gallons" v={fmtNum(f.l / 3.78541, 1)} /><Out l="Imp. gallons" v={fmtNum(f.l / 4.54609, 1)} /></dl>
        <p className="mt-2 text-[10.5px] text-ink-3">Typical: Jet A-1 0.80 kg/L (0.775–0.840), Avgas 100LL 0.72 kg/L.</p>
      </Panel>
    </div>
  );
}
