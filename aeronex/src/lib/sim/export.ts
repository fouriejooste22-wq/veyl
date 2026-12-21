import type { RoutePoint } from "../route/types";
import type { FlightPlanInput } from "../plan/types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** MSFS WorldPosition string: N47° 26' 56.31",W122° 18' 32.95",+000433.00 */
export function msfsWorldPosition(lat: number, lon: number, altFt = 0): string {
  const f = (v: number, p: string, n: string) => {
    const a = Math.abs(v); const d = Math.floor(a); const mf = (a - d) * 60; const m = Math.floor(mf); const sec = (mf - m) * 60;
    return `${v >= 0 ? p : n}${d}° ${m}' ${sec.toFixed(2)}"`;
  };
  const alt = (altFt >= 0 ? "+" : "-") + Math.abs(altFt).toFixed(2).padStart(9, "0");
  return `${f(lat, "N", "S")},${f(lon, "E", "W")},${alt}`;
}

const plnType = (k: string) => (k === "AIRPORT" ? "Airport" : k.startsWith("VOR") || k === "VORTAC" || k === "DME" || k === "TACAN" ? "VOR" : k.startsWith("NDB") ? "NDB" : k === "LATLON" ? "User" : "Intersection");

/**
 * Microsoft Flight Simulator flight plan (.PLN, AceXML) — loadable in MSFS 2020/2024 on PC via the World Map.
 * Procedures (SID/STAR/approach) are written as their waypoints; select procedures in the sim's EFB/FMS.
 */
export function toMsfsPln(p: FlightPlanInput, points: RoutePoint[], depElevFt: number, arrElevFt: number, depName = "", arrName = ""): string {
  const dep = points[0], arr = points[points.length - 1];
  const wps = points.map((pt, i) => {
    const isAirport = (i === 0 || i === points.length - 1) && pt.kind === "AIRPORT";
    const id = pt.kind === "LATLON" ? `WP${i}` : pt.ident;
    const alt = i === 0 ? depElevFt : i === points.length - 1 ? arrElevFt : 0;
    return `        <ATCWaypoint id="${esc(id)}">
            <ATCWaypointType>${isAirport ? "Airport" : plnType(pt.kind)}</ATCWaypointType>
            <WorldPosition>${msfsWorldPosition(pt.lat, pt.lon, alt)}</WorldPosition>${pt.via && !["DCT", ""].includes(pt.via) && pt.segment === "ENR" ? `\n            <ATCAirway>${esc(pt.via)}</ATCAirway>` : ""}${pt.segment === "SID" ? `\n            <DepartureFP>${esc(pt.via)}</DepartureFP>` : ""}${pt.segment === "STAR" ? `\n            <ArrivalFP>${esc(pt.via)}</ArrivalFP>` : ""}${pt.kind !== "LATLON" ? `
            <ICAO>${pt.region ? `\n                <ICAORegion>${esc(pt.region)}</ICAORegion>` : ""}
                <ICAOIdent>${esc(pt.ident)}</ICAOIdent>
            </ICAO>` : ""}
        </ATCWaypoint>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<SimBase.Document Type="AceXML" version="1,0">
    <Descr>AceXML Document</Descr>
    <FlightPlan.FlightPlan>
        <Title>${esc(dep.ident)} to ${esc(arr.ident)}</Title>
        <FPType>${p.flightRules}</FPType>
        <RouteType>${p.flightRules === "VFR" ? "VOR" : p.cruiseFl >= 180 ? "HighAlt" : "LowAlt"}</RouteType>
        <CruisingAlt>${p.cruiseFl * 100}</CruisingAlt>
        <DepartureID>${esc(dep.ident)}</DepartureID>
        <DepartureLLA>${msfsWorldPosition(dep.lat, dep.lon, depElevFt)}</DepartureLLA>
        <DestinationID>${esc(arr.ident)}</DestinationID>
        <DestinationLLA>${msfsWorldPosition(arr.lat, arr.lon, arrElevFt)}</DestinationLLA>
        <Descr>${esc(dep.ident)}, ${esc(arr.ident)} — AERONEX</Descr>${p.departureRunway ? `\n        <DeparturePosition>${esc(p.departureRunway)}</DeparturePosition>` : ""}
        <DepartureName>${esc(depName)}</DepartureName>
        <DestinationName>${esc(arrName)}</DestinationName>
        <AppVersion>
            <AppVersionMajor>11</AppVersionMajor>
            <AppVersionBuild>282174</AppVersionBuild>
        </AppVersion>
${wps}
    </FlightPlan.FlightPlan>
</SimBase.Document>
`;
}

/** X-Plane 11/12 FMS v1100 flight plan. */
export function toXplaneFms(p: FlightPlanInput, points: RoutePoint[], depElevFt: number, arrElevFt: number, cycle: string | null): string {
  const code = (k: string, i: number, n: number) => ((i === 0 || i === n - 1) && k === "AIRPORT" ? 1 : k.startsWith("NDB") ? 2 : k.startsWith("VOR") || k === "VORTAC" ? 3 : k === "LATLON" ? 28 : 11);
  const lines = ["I", "1100 Version", `CYCLE ${cycle ?? "0000"}`, `ADEP ${points[0].ident}`];
  if (p.departureRunway) lines.push(`DEPRWY RW${p.departureRunway.replace(/^RW/, "")}`);
  if (p.sid) lines.push(`SID ${p.sid}`);
  if (p.sidTransition) lines.push(`SIDTRANS ${p.sidTransition}`);
  lines.push(`ADES ${points[points.length - 1].ident}`);
  if (p.arrivalRunway) lines.push(`DESRWY RW${p.arrivalRunway.replace(/^RW/, "")}`);
  if (p.star) lines.push(`STAR ${p.star}`);
  if (p.starTransition) lines.push(`STARTRANS ${p.starTransition}`);
  if (p.approach) lines.push(`APP ${p.approach}`);
  lines.push(`NUMENR ${points.length}`);
  points.forEach((pt, i) => {
    const via = i === 0 ? "ADEP" : i === points.length - 1 ? "ADES" : pt.segment === "ENR" && pt.via && pt.via !== "DCT" ? pt.via : "DRCT";
    const alt = i === 0 ? depElevFt : i === points.length - 1 ? arrElevFt : p.cruiseFl * 100;
    const id = pt.kind === "LATLON" ? `${pt.lat >= 0 ? "+" : "-"}${Math.abs(pt.lat).toFixed(3)}_${pt.lon >= 0 ? "+" : "-"}${Math.abs(pt.lon).toFixed(3)}` : pt.ident;
    lines.push(`${code(pt.kind, i, points.length)} ${id} ${via} ${alt.toFixed(6)} ${pt.lat.toFixed(6)} ${pt.lon.toFixed(6)}`);
  });
  return lines.join("\n") + "\n";
}

/** ICAO FPL item 15 style route summary. */
export function icaoRouteItem15(p: FlightPlanInput, routeString: string, tasKt: number): string {
  const speed = `N${String(Math.round(tasKt)).padStart(4, "0")}`;
  const lvl = p.flightRules === "VFR" ? "VFR" : `F${String(p.cruiseFl).padStart(3, "0")}`;
  return `${speed}${lvl} ${routeString || "DCT"}`.trim();
}

/** Full ICAO flight plan message (FPL) — for reference/online-network filing. */
export function icaoFpl(p: FlightPlanInput, o: { icaoType: string; wake: string; equipment: string; routeString: string; tasKt: number; eetMin: number; registration: string; altn2?: string }): string {
  const d = new Date(p.departureTimeUtc);
  const hhmm = (dt: Date) => `${String(dt.getUTCHours()).padStart(2, "0")}${String(dt.getUTCMinutes()).padStart(2, "0")}`;
  const eet = `${String(Math.floor(o.eetMin / 60)).padStart(2, "0")}${String(Math.round(o.eetMin % 60)).padStart(2, "0")}`;
  const dof = `${String(d.getUTCFullYear()).slice(2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const item18 = [`DOF/${dof}`, o.registration ? `REG/${o.registration.replace(/-/g, "")}` : null, p.remarks ? `RMK/${p.remarks.toUpperCase().replace(/[^A-Z0-9 ]/g, "")}` : null].filter(Boolean).join(" ");
  return `(FPL-${p.callsign || "XXXXX"}-${p.flightRules === "IFR" ? "I" : "V"}S
-${o.icaoType}/${o.wake}-${o.equipment}
-${p.departure}${hhmm(d)}
-${icaoRouteItem15(p, o.routeString, o.tasKt)}
-${p.destination}${eet}${p.alternate ? " " + p.alternate : ""}
-${item18})`;
}
