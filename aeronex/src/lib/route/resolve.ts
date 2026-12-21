import { distanceNm, parseCoordinateToken, toCoordinateToken, type LatLon } from "../calc/geo";
import { describeAltitude } from "../navdata/xplane";
import type { AirwaySegment, NavCandidate, NavLookup, ProcLeg, ResolvedRoute, RouteIssue, RoutePoint, RouteRequest } from "./types";

const SPEED_LEVEL = /^(N\d{4}|M\d{3}|K\d{4})(F\d{3}|A\d{3}|S\d{4}|M\d{4}|VFR)$/;
const pick = (cands: NavCandidate[], near: LatLon | null): NavCandidate | null => {
  if (!cands.length) return null;
  if (!near) return cands[0];
  // Prefer AIRAC nav data over OurAirports when equally close
  return [...cands].sort((a, b) => distanceNm(near, a) - distanceNm(near, b) + (a.source === b.source ? 0 : a.source === "navdata" ? -0.01 : 0.01))[0];
};

/** Build the airway graph path between two fixes along a named airway (BFS). */
export function airwayPath(segs: AirwaySegment[], from: { ident: string; lat: number; lon: number }, to: string): { path: { ident: string; lat: number; lon: number; region: string | null }[]; wrongWay: boolean } | null {
  const key = (i: string, lat: number, lon: number) => `${i}@${lat.toFixed(3)},${lon.toFixed(3)}`;
  type Node = { ident: string; lat: number; lon: number; region: string | null };
  const adj = new Map<string, { node: Node; allowed: boolean }[]>();
  const add = (a: Node, b: Node, allowed: boolean) => {
    const k = key(a.ident, a.lat, a.lon);
    if (!adj.has(k)) adj.set(k, []);
    adj.get(k)!.push({ node: b, allowed });
  };
  for (const s of segs) {
    const A = { ident: s.fromIdent, lat: s.fromLat, lon: s.fromLon, region: s.fromRegion };
    const B = { ident: s.toIdent, lat: s.toLat, lon: s.toLon, region: s.toRegion };
    add(A, B, s.direction !== "B");
    add(B, A, s.direction !== "F");
  }
  // Start node: the airway node with this ident closest to the given position
  const starts = [...adj.keys()].filter((k) => k.startsWith(from.ident + "@"));
  if (!starts.length) return null;
  const startKey = starts.sort((a, b) => {
    const pa = a.split("@")[1].split(",").map(Number), pb = b.split("@")[1].split(",").map(Number);
    return distanceNm(from, { lat: pa[0], lon: pa[1] }) - distanceNm(from, { lat: pb[0], lon: pb[1] });
  })[0];
  const [sLat, sLon] = startKey.split("@")[1].split(",").map(Number);
  const startNode: Node = { ident: from.ident, lat: sLat, lon: sLon, region: null };
  const prev = new Map<string, { k: string; node: Node; allowed: boolean } | null>([[startKey, null]]);
  const nodes = new Map<string, Node>([[startKey, startNode]]);
  const queue = [startKey];
  let endKey: string | null = null;
  while (queue.length) {
    const k = queue.shift()!;
    if (nodes.get(k)!.ident === to && k !== startKey) { endKey = k; break; }
    for (const e of adj.get(k) ?? []) {
      const nk = key(e.node.ident, e.node.lat, e.node.lon);
      if (prev.has(nk)) continue;
      prev.set(nk, { k, node: e.node, allowed: e.allowed });
      nodes.set(nk, e.node);
      queue.push(nk);
    }
  }
  if (!endKey) return null;
  const path: Node[] = [];
  let wrongWay = false;
  let cur: string | null = endKey;
  while (cur && cur !== startKey) {
    const p: { k: string; node: Node; allowed: boolean } = prev.get(cur)!;
    path.unshift(p.node);
    if (!p.allowed) wrongWay = true;
    cur = p.k;
  }
  return { path, wrongWay };
}

/** Assemble a procedure (SID/STAR/APPCH) leg list for the chosen transitions. */
export function assembleProcedure(legs: ProcLeg[], kind: ProcLeg["kind"], runway: string | null | undefined, transition: string | null | undefined): { legs: ProcLeg[]; issues: RouteIssue[] } {
  const issues: RouteIssue[] = [];
  const rwyKey = runway ? `RW${runway.replace(/^RW/, "")}` : null;
  const byTrans = (t: string) => legs.filter((l) => l.transition === t).sort((a, b) => a.seq - b.seq);
  const transitions = [...new Set(legs.map((l) => l.transition))];
  const rwyTrans = transitions.filter((t) => /^RW/.test(t) || t === "ALL");
  const common = legs.filter((l) => l.transition === "" || l.transition === " ").sort((a, b) => a.seq - b.seq);
  const enrTrans = transitions.filter((t) => t && !/^RW/.test(t) && t !== "ALL");

  let rwyLegs: ProcLeg[] = [];
  if (kind !== "APPCH" && rwyTrans.length) {
    const exact = rwyKey ? rwyTrans.find((t) => t === rwyKey) ?? rwyTrans.find((t) => t.endsWith("B") && rwyKey.startsWith(t.slice(0, 4))) : null;
    const chosen = exact ?? (rwyTrans.length === 1 ? rwyTrans[0] : null);
    if (chosen) rwyLegs = byTrans(chosen);
    else issues.push({ level: "warning", message: `${kind} runway transition not selected (${rwyTrans.join(", ")}). Select a runway.` });
  }
  let enrLegs: ProcLeg[] = [];
  if (transition) {
    if (enrTrans.includes(transition)) enrLegs = byTrans(transition);
    else issues.push({ level: "error", token: transition, message: `Transition ${transition} not found for this ${kind}.` });
  }
  let ordered: ProcLeg[];
  if (kind === "SID") ordered = [...rwyLegs, ...common, ...enrLegs];
  else if (kind === "STAR") ordered = [...enrLegs, ...common, ...rwyLegs];
  else ordered = [...enrLegs, ...legs.filter((l) => l.routeType !== "A").sort((a, b) => a.seq - b.seq)]; // approach transition + final
  return { legs: ordered, issues };
}

/**
 * Resolve an ICAO route (item 15 style) plus selected procedures into a validated point list.
 * Accepts: fix/navaid identifiers, airways, DCT, SID/STAR names, lat/lon tokens (2630S02815E / 26S028E),
 * speed/level groups (ignored with a note), and FIX/N0450F350 change groups.
 */
export function resolveRoute(req: RouteRequest, nav: NavLookup): ResolvedRoute {
  const issues: RouteIssue[] = [];
  const points: RoutePoint[] = [];
  const dep = nav.airport(req.departure);
  const arr = nav.airport(req.destination);
  if (!dep) issues.push({ level: "error", token: req.departure, message: `Departure airport ${req.departure || "(blank)"} not found.` });
  if (!arr) issues.push({ level: "error", token: req.destination, message: `Destination airport ${req.destination || "(blank)"} not found.` });
  if (!dep || !arr) return { points, issues, routeString: req.route, distanceNm: 0, directDistanceNm: 0 };

  points.push({ ident: dep.ident, kind: "AIRPORT", name: dep.name, lat: dep.lat, lon: dep.lon, via: "", segment: "DEP", source: dep.source });
  const last = () => points[points.length - 1];
  const addFix = (c: { ident: string; lat: number; lon: number; kind?: string; name?: string | null; region?: string | null; source?: string }, via: string, segment: RoutePoint["segment"], extra: Partial<RoutePoint> = {}) => {
    const l = last();
    if (l && l.ident === c.ident && Math.abs(l.lat - c.lat) < 1e-4 && Math.abs(l.lon - c.lon) < 1e-4) return; // de-duplicate joins
    points.push({ ident: c.ident, kind: c.kind ?? "FIX", name: c.name ?? null, lat: c.lat, lon: c.lon, region: c.region ?? null, via, segment, source: c.source ?? "navdata", ...extra });
  };

  const procToPoints = (airport: string, kind: ProcLeg["kind"], name: string, runway: string | null | undefined, transition: string | null | undefined, segment: RoutePoint["segment"]) => {
    const legs = nav.procedureLegs(airport, kind, name);
    if (!legs.length) {
      issues.push({ level: "error", token: name, message: `${kind} ${name} not found at ${airport} in the imported nav data.` });
      return;
    }
    const asm = assembleProcedure(legs, kind, runway, transition);
    issues.push(...asm.issues);
    for (const l of asm.legs) {
      if (!l.fix) continue;
      if (/^RW\d/.test(l.fix)) continue; // runway threshold — represented by the airport
      const cand = pick(nav.candidates(l.fix).filter((c) => !l.fixRegion || !c.region || c.region === l.fixRegion), last());
      if (!cand) { issues.push({ level: "error", token: l.fix, message: `${kind} ${name}: fix ${l.fix} not found in nav data.` }); continue; }
      addFix(cand, name, segment, { altConstraint: describeAltitude(l.altDesc, l.alt1, l.alt2) || undefined, speedConstraint: l.speed ? `${Number(l.speed)} kt` : undefined });
    }
  };

  // --- tokenise
  let tokens = req.route.toUpperCase().replace(/[^A-Z0-9/ \n\t.-]/g, " ").split(/\s+/).filter(Boolean);
  if (tokens[0] === dep.ident || tokens[0]?.startsWith(dep.ident + "/")) tokens = tokens.slice(1);
  if (tokens[tokens.length - 1] === arr.ident) tokens = tokens.slice(0, -1);

  const sidNames = new Set(nav.procedureNames(dep.ident, "SID"));
  const starNames = new Set(nav.procedureNames(arr.ident, "STAR"));
  let sid = req.sid || null, star = req.star || null;
  let sidTrans = req.sidTransition || null, starTrans = req.starTransition || null;
  // SID/STAR given inside the route string (e.g. "ABBEY3 ABBEY ...")
  if (tokens.length && sidNames.has(tokens[0].split(".")[0])) { const [n, t] = tokens.shift()!.split("."); sid = sid ?? n; sidTrans = sidTrans ?? t ?? null; }
  if (tokens.length && starNames.has(tokens[tokens.length - 1].split(".")[0])) { const [n, t] = tokens.pop()!.split("."); star = star ?? n; starTrans = starTrans ?? t ?? null; }
  if (tokens[0] === "SID") tokens.shift();
  if (tokens[tokens.length - 1] === "STAR") tokens.pop();

  if (sid) procToPoints(dep.ident, "SID", sid, req.departureRunway, sidTrans, "SID");

  let pendingAirway: string | null = null;
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    let tok = tokens[i];
    if (tok.includes("/")) {
      const [fix, grp] = tok.split("/");
      if (grp && !SPEED_LEVEL.test(grp)) issues.push({ level: "warning", token: tok, message: `Unrecognised change group "${grp}".` });
      else if (grp) issues.push({ level: "info", token: tok, message: `Speed/level change ${grp} at ${fix} noted (profile uses planned cruise level).` });
      tok = fix;
    }
    if (SPEED_LEVEL.test(tok)) { issues.push({ level: "info", token: tok, message: `Initial speed/level group ${tok} noted.` }); continue; }
    if (tok === "DCT") { out.push("DCT"); pendingAirway = null; continue; }
    const coord = parseCoordinateToken(tok);
    if (coord) {
      if (pendingAirway) { issues.push({ level: "error", token: pendingAirway, message: `Airway ${pendingAirway} cannot end at a coordinate.` }); pendingAirway = null; }
      addFix({ ident: toCoordinateToken(coord), kind: "LATLON", ...coord, source: "user" }, "DCT", "ENR");
      out.push(tok);
      continue;
    }
    const next = tokens[i + 1];
    // Airway? (needs fix on both sides)
    const segs = nav.hasNavdata() && points.length > 0 && next && next !== "DCT" ? nav.airwaySegments(tok) : [];
    if (segs.length) {
      const exitIdent = next.split("/")[0];
      const from = last();
      const p = airwayPath(segs, from, exitIdent);
      if (!segs.some((s) => s.fromIdent === from.ident || s.toIdent === from.ident)) {
        issues.push({ level: "error", token: tok, message: `${from.ident} is not on airway ${tok}.` });
      } else if (!p) {
        issues.push({ level: "error", token: tok, message: `${exitIdent} is not reachable on airway ${tok} from ${from.ident}.` });
      } else {
        if (p.wrongWay) issues.push({ level: "warning", token: tok, message: `Airway ${tok} is one-way and is flown against its direction between ${from.ident} and ${exitIdent}.` });
        const cands = nav.candidates(exitIdent);
        for (const n of p.path) {
          const c = cands.find((x) => Math.abs(x.lat - n.lat) < 1e-3 && Math.abs(x.lon - n.lon) < 1e-3) ?? nav.candidates(n.ident).find((x) => Math.abs(x.lat - n.lat) < 1e-3 && Math.abs(x.lon - n.lon) < 1e-3);
          addFix({ ident: n.ident, lat: n.lat, lon: n.lon, region: n.region, kind: c?.kind ?? "FIX", name: c?.name ?? null, source: "navdata" }, tok, "ENR");
        }
        out.push(tok, exitIdent);
        i++; // exit fix consumed
        continue;
      }
      out.push(tok);
      continue;
    }
    // Fix / navaid / airport
    const cands = nav.candidates(tok);
    const c = pick(cands, last());
    if (!c) {
      const looksAirway = /^[A-Z]{1,2}\d{1,4}[A-Z]?$/.test(tok);
      issues.push({ level: "error", token: tok, message: looksAirway && !nav.hasNavdata() ? `${tok} looks like an airway, but no airway data is imported (Settings → Navigation data).` : looksAirway ? `Airway ${tok} not found or not usable here.` : `Unknown fix ${tok}.` });
      out.push(tok);
      continue;
    }
    if (cands.length > 1) {
      const d = distanceNm(last(), c);
      if (d > 600) issues.push({ level: "warning", token: tok, message: `${tok} is ambiguous; nearest match is ${Math.round(d)} NM from the previous point — verify.` });
    }
    addFix(c, "DCT", "ENR");
    out.push(tok);
  }

  if (star) procToPoints(arr.ident, "STAR", star, req.arrivalRunway, starTrans, "STAR");
  if (req.approach) procToPoints(arr.ident, "APPCH", req.approach, null, req.approachTransition, "APPCH");
  addFix({ ident: arr.ident, kind: "AIRPORT", name: arr.name, lat: arr.lat, lon: arr.lon, source: arr.source }, points.length > 1 ? "DCT" : "DCT", "ARR");

  // --- continuity and plausibility checks
  let dist = 0;
  for (let i = 1; i < points.length; i++) {
    const d = distanceNm(points[i - 1], points[i]);
    dist += d;
    if (d > 1500) issues.push({ level: "warning", token: points[i].ident, message: `Leg ${points[i - 1].ident} → ${points[i].ident} is ${Math.round(d)} NM — check for a mis-resolved identifier.` });
  }
  const direct = distanceNm(dep, arr);
  if (direct > 50 && dist / direct > 1.4) issues.push({ level: "warning", message: `Route is ${Math.round((dist / direct - 1) * 100)} % longer than the great-circle distance.` });
  if (points.length === 2 && req.route.trim() === "") issues.push({ level: "info", message: "No route entered — planning direct (great-circle) between airports." });
  if (!nav.hasNavdata()) issues.push({ level: "info", message: "No AIRAC navigation data imported: airways, RNAV waypoints and procedures are unavailable. Navaids (OurAirports) and coordinates still work." });

  const routeString = [sid ? `${sid}${sidTrans ? "." + sidTrans : ""}` : null, ...out, star ? `${star}${starTrans ? "." + starTrans : ""}` : null].filter(Boolean).join(" ");
  return { points, issues, routeString, distanceNm: dist, directDistanceNm: direct };
}
