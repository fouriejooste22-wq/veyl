import type Database from "better-sqlite3";
import { parseAirways, parseCifp, parseFixes, parseHeader, parseNavaids } from "./xplane";

export interface ImportFile { name: string; text: string; }
export interface ImportReport { cycle: string | null; source: string; fixes: number; navaids: number; airwaySegments: number; procedureLegs: number; procedureAirports: number; warnings: string[]; }

/**
 * Import X-Plane-format navigation data into navdata.db. Files are recognised by name:
 *  earth_fix.dat, earth_nav.dat, earth_awy.dat, and CIFP airport files (<ICAO>.dat).
 * Re-importing replaces previously imported navdata (OurAirports data is untouched).
 */
export function importXplaneNavdata(db: Database.Database, files: ImportFile[], sourceLabel = "X-Plane format nav data"): ImportReport {
  const report: ImportReport = { cycle: null, source: sourceLabel, fixes: 0, navaids: 0, airwaySegments: 0, procedureLegs: 0, procedureAirports: 0, warnings: [] };
  const by = (n: string) => files.find((f) => f.name.toLowerCase().endsWith(n));
  const fixF = by("earth_fix.dat"), navF = by("earth_nav.dat"), awyF = by("earth_awy.dat");
  const cifp = files.filter((f) => /(^|[\\/])[A-Z0-9]{3,4}\.dat$/i.test(f.name) && !/earth_/i.test(f.name));
  const headers = [fixF, navF, awyF].filter(Boolean).map((f) => parseHeader(f!.text));
  const cycles = new Set(headers.map((h) => h.cycle).filter(Boolean));
  if (cycles.size > 1) report.warnings.push(`Files are from different AIRAC cycles: ${[...cycles].join(", ")}`);
  report.cycle = headers.find((h) => h.cycle)?.cycle ?? null;
  const copyright = headers.find((h) => h.copyright)?.copyright ?? null;

  const tx = db.transaction(() => {
    const coord = new Map<string, { lat: number; lon: number }>();
    const insP = db.prepare(`INSERT INTO navpoints (ident, kind, name, lat, lon, freq, region, airport, country, elev_ft, magvar, channel, source) VALUES (?,?,?,?,?,?,?,?,NULL,?,NULL,NULL,'navdata')`);
    if (fixF) {
      db.exec("DELETE FROM navpoints WHERE source='navdata' AND kind='FIX'");
      for (const f of parseFixes(fixF.text)) {
        insP.run(f.ident, "FIX", null, f.lat, f.lon, null, f.region, f.airport, null);
        coord.set(`${f.ident}|${f.region}|11`, f);
        report.fixes++;
      }
    }
    if (navF) {
      db.exec("DELETE FROM navpoints WHERE source='navdata' AND kind<>'FIX'");
      for (const n of parseNavaids(navF.text)) {
        insP.run(n.ident, n.kind, n.name, n.lat, n.lon, n.freq, n.region, n.airport, n.elevFt);
        coord.set(`${n.ident}|${n.region}|${n.kind === "NDB" ? 2 : 3}`, n);
        report.navaids++;
      }
    }
    if (awyF) {
      if (!fixF || !navF) {
        // fall back to coordinates already stored in the DB
        const rows = db.prepare("SELECT ident, region, kind, lat, lon FROM navpoints WHERE source='navdata'").all() as { ident: string; region: string; kind: string; lat: number; lon: number }[];
        for (const r of rows) coord.set(`${r.ident}|${r.region}|${r.kind === "FIX" ? 11 : r.kind === "NDB" ? 2 : 3}`, r);
      }
      db.exec("DELETE FROM airway_segments");
      const ins = db.prepare("INSERT INTO airway_segments VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      let missing = 0;
      for (const s of parseAirways(awyF.text)) {
        const a = coord.get(`${s.fromIdent}|${s.fromRegion}|${s.fromType}`);
        const b = coord.get(`${s.toIdent}|${s.toRegion}|${s.toType}`);
        if (!a || !b) { missing++; continue; }
        for (const name of s.airways) {
          ins.run(name, null, s.fromIdent, s.fromRegion, a.lat, a.lon, s.toIdent, s.toRegion, b.lat, b.lon, s.direction, s.level, s.baseFl, s.topFl);
          report.airwaySegments++;
        }
      }
      if (missing) report.warnings.push(`${missing} airway segments skipped: end-point not found in fix/navaid data.`);
    }
    if (cifp.length) {
      const insL = db.prepare("INSERT INTO procedures VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
      const insR = db.prepare("INSERT INTO proc_runways VALUES (?,?,?,?,?)");
      const delL = db.prepare("DELETE FROM procedures WHERE airport=?");
      const delR = db.prepare("DELETE FROM proc_runways WHERE airport=?");
      for (const f of cifp) {
        const icao = /([A-Z0-9]{3,4})\.dat$/i.exec(f.name)![1].toUpperCase();
        const { legs, runways } = parseCifp(f.text);
        if (!legs.length && !runways.length) continue;
        delL.run(icao); delR.run(icao);
        for (const l of legs) {
          insL.run(icao, l.kind, l.name, l.transition, l.routeType, l.seq, l.fix || null, l.fixRegion || null, l.pathTerm, l.altDesc, l.alt1, l.alt2, l.speed, l.course, l.dist, l.raw);
          report.procedureLegs++;
        }
        for (const r of runways) insR.run(icao, r.ident, r.lat, r.lon, r.raw);
        report.procedureAirports++;
      }
    }
    const set = db.prepare("INSERT OR REPLACE INTO nav_meta VALUES (?,?)");
    if (report.cycle) set.run("airac_cycle", report.cycle);
    set.run("navdata_source", sourceLabel);
    if (copyright) set.run("navdata_copyright", copyright);
    set.run("navdata_imported_at", new Date().toISOString());
    const counts = {
      fixes: (db.prepare("SELECT COUNT(*) c FROM navpoints WHERE source='navdata' AND kind='FIX'").get() as { c: number }).c,
      navaids: (db.prepare("SELECT COUNT(*) c FROM navpoints WHERE source='navdata' AND kind<>'FIX'").get() as { c: number }).c,
      airwaySegments: (db.prepare("SELECT COUNT(*) c FROM airway_segments").get() as { c: number }).c,
      procedureAirports: (db.prepare("SELECT COUNT(DISTINCT airport) c FROM procedures").get() as { c: number }).c,
    };
    set.run("navdata_counts", JSON.stringify(counts));
  });
  tx();
  return report;
}
