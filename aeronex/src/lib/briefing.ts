import type { FlightPlanInput, PlanResult } from "./plan/types";
import type { AircraftProfile } from "./aircraft/types";
import type { Metar, Taf, Sigmet } from "./weather/types";
import type { Notam } from "./notam/parse";

export interface AirportBrief { icao: string; name: string; elevFt: number | null; lat: number; lon: number; runways: { ident: string; lengthFt: number | null; surface: string }[]; frequencies: { type: string; mhz: number }[]; }

export interface BriefingData {
  generatedAt: string;
  input: FlightPlanInput;
  result: PlanResult;
  aircraft: AircraftProfile | null;
  airports: Record<string, AirportBrief | null>;
  metars: Record<string, Metar | null>;
  tafs: Record<string, Taf | null>;
  wxStatus: { metar: "ok" | "unavailable"; taf: "ok" | "unavailable"; sigmet: "ok" | "unavailable"; error?: string };
  sigmets: Sigmet[];
  notams: Record<string, { status: "ok" | "unavailable"; reason?: string; notams: Notam[] }>;
  unit: "kg" | "lb";
}

const pad = (s: string | number, n: number) => String(s).padEnd(n).slice(0, n);
const lpad = (s: string | number, n: number) => String(s).padStart(n).slice(-n);
const hhmm = (min: number) => `${String(Math.floor(Math.round(min) / 60)).padStart(2, "0")}${String(Math.round(min) % 60).padStart(2, "0")}`;
const z = (iso: string | null | undefined) => (iso ? `${iso.slice(11, 13)}${iso.slice(14, 16)}Z` : "----Z");
const deg = (v: number) => String(Math.round(((v % 360) + 360) % 360) || 360).padStart(3, "0");
const W = 69;
const rule = (c = "-") => c.repeat(W);
const wrap = (s: string, w = W) => { const out: string[] = []; let line = ""; for (const word of s.split(/\s+/)) { if ((line + " " + word).trim().length > w) { out.push(line); line = word; } else line = (line + " " + word).trim(); } if (line) out.push(line); return out; };

/** Operational warnings derived from plan, weather and NOTAM data. */
export function operationalWarnings(d: BriefingData): string[] {
  const w = [...d.result.warnings];
  for (const i of d.result.issues) if (i.level !== "info") w.push(`ROUTE: ${i.token ? i.token + " — " : ""}${i.message}`);
  for (const [icao, m] of Object.entries(d.metars)) {
    if (!m) continue;
    if (m.flightCategory === "IFR" || m.flightCategory === "LIFR") w.push(`${icao}: ${m.flightCategory} conditions reported (ceiling ${m.ceilingFt ?? "—"} ft, vis ${m.visibilityM ?? "—"} m).`);
    if (m.wx && /TS/.test(m.wx)) w.push(`${icao}: thunderstorm reported (${m.wx}).`);
    if ((m.gustKt ?? 0) >= 25) w.push(`${icao}: gusts ${m.gustKt} kt.`);
    if (m.observed && Date.now() - new Date(m.observed).getTime() > 2 * 3600e3) w.push(`${icao}: METAR is older than 2 h.`);
  }
  for (const [icao, n] of Object.entries(d.notams)) {
    if (n.status === "unavailable") w.push(`${icao}: NOTAM information unavailable — obtain NOTAMs from another source.`);
    for (const x of n.notams.filter((x) => x.severity === "critical")) w.push(`${icao} NOTAM ${x.id}: ${x.text.slice(0, 120)}`);
  }
  if (d.sigmets.length) w.push(`${d.sigmets.length} SIGMET/AIRMET area(s) within 150 NM of the route.`);
  if (d.wxStatus.metar === "unavailable") w.push("Live METARs unavailable at briefing time.");
  return [...new Set(w)];
}

/** Airline-style plain-text OFP (69 columns). Used for the PDF and .txt export. */
export function buildOfpText(d: BriefingData): string[] {
  const { input: p, result: r, aircraft: ac } = d;
  const k = d.unit === "lb" ? 2.2046226 : 1;
  const u = d.unit.toUpperCase();
  const m = (kg: number | null | undefined) => (kg == null ? "-----" : lpad(Math.round(kg * k), 7));
  const L: string[] = [];
  const h = (t: string) => { L.push(""); L.push(rule("=")); L.push(t); L.push(rule("=")); };
  L.push(`AERONEX OPERATIONAL FLIGHT PLAN          FOR FLIGHT SIMULATION ONLY`);
  L.push(rule("="));
  L.push(`${pad(p.callsign || p.flightNumber || "-----", 10)} ${pad(p.flightNumber, 8)} ${p.departure}-${p.destination}  ALTN ${p.alternate || "NIL "}   ${p.flightRules}`);
  L.push(`DATE ${p.departureTimeUtc.slice(0, 10)}  ETD ${z(r.times.offBlock)}  ETA ${z(r.times.landing)}  STA ${z(r.times.onBlock)}`);
  L.push(`ACFT ${pad(ac?.icaoType ?? "----", 5)} REG ${pad(ac?.registration || "-----", 8)} ${pad(ac?.name ?? "", 30)}`);
  L.push(`CRZ FL${String(p.cruiseFl).padStart(3, "0")}  CI ${p.costIndex ?? "--"}  AVG W/C ${r.profile.avgWindComponentKt >= 0 ? "P" : "M"}${lpad(Math.abs(Math.round(r.profile.avgWindComponentKt)), 3)}  ISA ${r.profile.avgIsaDevC >= 0 ? "P" : "M"}${String(Math.abs(Math.round(r.profile.avgIsaDevC))).padStart(2, "0")}  GND DIST ${Math.round(r.profile.totalDistNm)} NM`);
  L.push(`AIRAC ${r.navdata.airac ?? "NONE"}  NAV ${r.navdata.source.slice(0, 40)}`);
  L.push(`GENERATED ${d.generatedAt.slice(0, 16).replace("T", " ")}Z`);

  h(`FUEL (${u})                          TIME`);
  const f = r.fuel;
  const ff = r.profile.timeMin ? f.tripKg / r.profile.timeMin : 0;
  const row = (l: string, kg: number, t: string) => L.push(`${pad(l, 24)}${m(kg)}      ${t}`);
  row("TRIP", f.tripKg, hhmm(r.profile.timeMin));
  row(`CONT ${p.fuelPolicy.contingencyPct}%`, f.contingencyKg, ff ? hhmm(f.contingencyKg / ff) : "----");
  row(`ALTN ${p.alternate || ""}`, f.alternateKg, r.alternate ? hhmm(r.alternate.profile.timeMin) : "0000");
  row("FINAL RESERVE", f.finalReserveKg, hhmm(f.finalReserveMinutes));
  row("ADDITIONAL", f.additionalKg, "");
  row("MIN TAKEOFF FUEL", f.minimumTakeoffKg, "");
  row("EXTRA", f.extraKg, ff ? hhmm(f.extraKg / ff) : "");
  row("TAKEOFF FUEL", f.takeoffKg, "");
  row("TAXI", f.taxiKg, "");
  row("BLOCK FUEL", f.blockKg, "");
  L.push(`${pad("EST FUEL AT DEST", 24)}${m(f.remainingAtDestKg)}`);

  h(`WEIGHTS (${u})        PLANNED       LIMIT     MARGIN`);
  const ms = r.mass;
  const wrow = (l: string, v: number | null, lim: number | null) => L.push(`${pad(l, 18)}${m(v)}     ${lim != null ? m(lim) : "  -----"}    ${v != null && lim != null ? m(lim - v) : ""}`);
  wrow("ZFW", ms.zfwKg, ms.limits.mzfw); wrow("TOW", ms.towKg, ms.limits.mtow); wrow("LDW", ms.lwKg, ms.limits.mlw);
  L.push(`PAYLOAD ${m(ms.payloadKg)}  PAX ${p.passengers}  CARGO ${m(p.cargoKg)}`);

  h("ROUTE");
  for (const l of wrap(`${p.departure}${p.departureRunway ? "/" + p.departureRunway : ""} ${r.route.routeString || "DCT"} ${p.destination}${p.arrivalRunway ? "/" + p.arrivalRunway : ""}`)) L.push(l);
  if (p.sid || p.star || p.approach) L.push(`SID ${p.sid || "NIL"}${p.sidTransition ? "." + p.sidTransition : ""}  STAR ${p.star || "NIL"}${p.starTransition ? "." + p.starTransition : ""}  APP ${p.approach || "NIL"}`);
  if (r.alternate) for (const l of wrap(`ALTN RTE: ${p.destination} ${r.alternate.route.routeString || "DCT"} ${p.alternate}  FL${r.alternate.cruiseFl}  ${Math.round(r.alternate.profile.totalDistNm)} NM`)) L.push(l);

  h("NAVLOG  (MC/MH MAGNETIC, WIND TRUE)");
  L.push("FIX      VIA      ALT   MC  MH  DIST  WIND   OAT  GS  ETE  ETO  FOB");
  L.push(rule());
  const varA = r.magVarDep ?? 0, varB = r.magVarArr ?? varA;
  const off = new Date(r.times.takeoff).getTime();
  r.profile.navlog.forEach((n, i) => {
    const pt = r.route.points[i];
    const v = varA + ((varB - varA) * i) / Math.max(1, r.profile.navlog.length - 1);
    const alt = i === 0 || i === r.profile.navlog.length - 1 ? "  GND" : n.altitudeFt >= 18000 ? `F${String(Math.round(n.altitudeFt / 100)).padStart(3, "0")}` : lpad(Math.round(n.altitudeFt / 100) * 100, 5);
    const eto = new Date(off + n.cumTimeMin * 60e3).toISOString();
    L.push(`${pad(n.ident, 8)} ${pad(i === 0 ? "" : pt?.via || "DCT", 8)}${lpad(alt, 5)} ${i ? deg(n.courseTrue - v) : "   "} ${i ? deg(n.headingTrue - v) : "   "} ${i ? lpad(Math.round(n.legDistNm), 4) : "    "}  ${i ? `${deg(n.windFromDeg)}/${String(Math.round(n.windKt)).padStart(3, "0")}` : "       "} ${i ? lpad(Math.round(n.oatC), 3) : "   "} ${i ? lpad(Math.round(n.groundSpeedKt), 3) : "   "} ${i ? hhmm(n.legTimeMin) : "    "} ${z(eto).slice(0, 4)} ${lpad(Math.round((f.takeoffKg - n.cumFuelKg) * k), 5)}`);
    if (pt?.altConstraint) L.push(`         ${pt.altConstraint}`);
  });
  L.push(rule());
  L.push(`TOTAL ${Math.round(r.profile.totalDistNm)} NM   ${hhmm(r.profile.timeMin)}   TOC ${Math.round(r.profile.topOfClimbNm)} NM   TOD ${Math.round(r.profile.totalDistNm - r.profile.topOfDescentNm)} NM BEFORE DEST`);
  L.push(`WINDS: ${r.wind.source}${r.wind.validTime ? " VALID " + r.wind.validTime.slice(0, 16).replace("T", " ") + "Z" : ""}`);

  h("WEATHER");
  const roles: [string, string][] = [["DEP", p.departure], ["DEST", p.destination], ...(p.alternate ? [["ALTN", p.alternate] as [string, string]] : [])];
  for (const [role, icao] of roles) {
    const mt = d.metars[icao], tf = d.tafs[icao];
    L.push(`${role} ${icao}`);
    if (d.wxStatus.metar === "unavailable") L.push("  METAR UNAVAILABLE");
    else for (const l of wrap(mt ? mt.raw : "NO METAR AVAILABLE", W - 2)) L.push("  " + l);
    if (d.wxStatus.taf === "unavailable") L.push("  TAF UNAVAILABLE");
    else for (const l of wrap(tf ? tf.raw : "NO TAF ISSUED", W - 2)) L.push("  " + l);
    L.push("");
  }
  L.push(`SIGMET/AIRMET WITHIN 150 NM OF ROUTE: ${d.wxStatus.sigmet === "unavailable" ? "UNAVAILABLE" : d.sigmets.length || "NIL"}`);
  for (const s of d.sigmets.slice(0, 8)) for (const l of wrap(`- ${s.hazard} ${s.fir ?? ""} ${z(s.validFrom)}-${z(s.validTo)} ${s.raw.replace(/\s+/g, " ").slice(0, 200)}`, W)) L.push(l);

  h("NOTAM");
  for (const [icao, n] of Object.entries(d.notams)) {
    L.push(`${icao}: ${n.status === "unavailable" ? "NOTAM INFORMATION UNAVAILABLE (NOT NIL)" : n.notams.length ? `${n.notams.length} NOTAM` : "NIL RETURNED BY PROVIDER"}`);
    for (const x of n.notams.slice(0, 25)) { for (const l of wrap(`${x.id} ${x.text}`, W - 2)) L.push("  " + l); }
  }

  h("OPERATIONAL WARNINGS");
  const warns = operationalWarnings(d);
  if (!warns.length) L.push("NIL");
  for (const w of warns) for (const [i, l] of wrap(w, W - 2).entries()) L.push((i ? "  " : "- ") + l);
  L.push("");
  L.push(rule("="));
  L.push("SIMULATOR PLANNING DOCUMENT - NOT FOR REAL-WORLD NAVIGATION OR");
  L.push("DISPATCH. PERFORMANCE VALUES ARE ESTIMATES. END OF OFP.");
  return L;
}

export async function downloadOfpPdf(lines: string[], filename: string) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const marginX = 42, marginY = 48, lh = 10.6;
  doc.setFont("courier", "normal");
  doc.setFontSize(8.6);
  const perPage = Math.floor((doc.internal.pageSize.getHeight() - 2 * marginY) / lh);
  let page = 0;
  for (let i = 0; i < lines.length; i += perPage) {
    if (page) doc.addPage();
    page++;
    lines.slice(i, i + perPage).forEach((l, j) => {
      const bold = /^=+$/.test(lines[i + j - 1] ?? "") && /^[A-Z]/.test(l) && /^=+$/.test(lines[i + j + 1] ?? "");
      doc.setFont("courier", bold ? "bold" : "normal");
      doc.text(l, marginX, marginY + j * lh);
    });
  }
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) { doc.setPage(p); doc.setFont("courier", "normal"); doc.setFontSize(7.5); doc.text(`AERONEX OFP  PAGE ${p}/${total}`, marginX, doc.internal.pageSize.getHeight() - 24); }
  doc.save(filename);
}
