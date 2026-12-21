/**
 * Build the airport / runway / frequency / navaid tables from OurAirports (public domain,
 * https://ourairports.com/data/). Downloads the CSVs from the official GitHub mirror unless
 * they already exist in data/raw (use --refresh to force a download).
 *
 *   npm run data:ourairports [-- --refresh]
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import tzlookup from "@photostructure/tz-lookup";
import { NAV_SCHEMA } from "../src/lib/server/schema";
import { csvObjects } from "../src/lib/navdata/csv";

const BASE = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/";
const FILES = ["airports", "runways", "navaids", "airport-frequencies", "countries", "regions"];
const dataDir = process.env.AERONEX_DATA_DIR || path.join(process.cwd(), "data");
const rawDir = path.join(dataDir, "raw");
const refresh = process.argv.includes("--refresh");

async function get(name: string): Promise<string> {
  const file = path.join(rawDir, `${name}.csv`);
  if (!refresh && fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  process.stdout.write(`Downloading ${name}.csv … `);
  const res = await fetch(BASE + name + ".csv");
  if (!res.ok) throw new Error(`Download failed for ${name}: HTTP ${res.status}`);
  const text = await res.text();
  fs.mkdirSync(rawDir, { recursive: true });
  fs.writeFileSync(file, text);
  console.log(`${(text.length / 1e6).toFixed(1)} MB`);
  return text;
}

const num = (s: string) => (s === "" ? null : Number(s));

async function main() {
  const texts: Record<string, string> = {};
  for (const f of FILES) texts[f] = await get(f);
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new Database(path.join(dataDir, "navdata.db"));
  db.pragma("journal_mode = WAL");
  db.exec(NAV_SCHEMA);

  const tx = db.transaction(() => {
    db.exec("DELETE FROM airports; DELETE FROM runways; DELETE FROM frequencies; DELETE FROM countries; DELETE FROM regions; DELETE FROM navpoints WHERE source='ourairports';");

    const insC = db.prepare("INSERT OR REPLACE INTO countries VALUES (?,?,?)");
    for (const c of csvObjects(texts.countries)) insC.run(c.code, c.name, c.continent);
    const insR = db.prepare("INSERT OR REPLACE INTO regions VALUES (?,?,?)");
    for (const r of csvObjects(texts.regions)) insR.run(r.code, r.name, r.iso_country);

    // Map OurAirports ident → our key (ICAO code where it exists)
    const identToKey = new Map<string, string>();
    const insA = db.prepare(`INSERT OR IGNORE INTO airports (icao, ident, type, name, lat, lon, elev_ft, continent, country, region, city, scheduled, iata, local_code, home_link, wikipedia, keywords, tz)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    let na = 0;
    for (const a of csvObjects(texts.airports)) {
      if (a.type === "closed") continue;
      const key = (a.icao_code || a.gps_code || a.ident).toUpperCase();
      const lat = Number(a.latitude_deg), lon = Number(a.longitude_deg);
      let tz: string | null = null;
      try { tz = tzlookup(lat, lon); } catch { tz = null; }
      const r = insA.run(key, a.ident, a.type, a.name, lat, lon, num(a.elevation_ft), a.continent, a.iso_country, a.iso_region, a.municipality,
        a.scheduled_service === "yes" ? 1 : 0, a.iata_code || null, a.local_code || null, a.home_link || null, a.wikipedia_link || null, a.keywords || null, tz);
      if (r.changes) { identToKey.set(a.ident, key); na++; }
    }

    const insRw = db.prepare("INSERT INTO runways VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    let nr = 0;
    for (const r of csvObjects(texts.runways)) {
      const key = identToKey.get(r.airport_ident);
      if (!key) continue;
      insRw.run(key, num(r.length_ft), num(r.width_ft), r.surface, r.lighted === "1" ? 1 : 0, r.closed === "1" ? 1 : 0,
        r.le_ident, num(r.le_latitude_deg), num(r.le_longitude_deg), num(r.le_elevation_ft), num(r.le_heading_degT), num(r.le_displaced_threshold_ft),
        r.he_ident, num(r.he_latitude_deg), num(r.he_longitude_deg), num(r.he_elevation_ft), num(r.he_heading_degT), num(r.he_displaced_threshold_ft));
      nr++;
    }

    const insF = db.prepare("INSERT INTO frequencies VALUES (?,?,?,?)");
    for (const f of csvObjects(texts["airport-frequencies"])) {
      const key = identToKey.get(f.airport_ident);
      if (key) insF.run(key, f.type, f.description, num(f.frequency_mhz));
    }

    const insN = db.prepare(`INSERT INTO navpoints (ident, kind, name, lat, lon, freq, region, airport, country, elev_ft, magvar, channel, source)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'ourairports')`);
    let nn = 0;
    for (const n of csvObjects(texts.navaids)) {
      if (!n.latitude_deg) continue;
      const khz = num(n.frequency_khz);
      const isNdb = n.type.startsWith("NDB");
      const freq = khz == null ? null : isNdb ? `${khz}` : (khz / 1000).toFixed(2);
      insN.run(n.ident, n.type, n.name, Number(n.latitude_deg), Number(n.longitude_deg), freq, null, n.associated_airport ? identToKey.get(n.associated_airport) ?? n.associated_airport : null,
        n.iso_country, num(n.elevation_ft), num(n.magnetic_variation_deg), n.dme_channel || null);
      nn++;
    }

    const set = db.prepare("INSERT OR REPLACE INTO nav_meta VALUES (?,?)");
    set.run("ourairports_built_at", new Date().toISOString());
    set.run("ourairports_counts", JSON.stringify({ airports: na, runways: nr, navaids: nn }));
    console.log(`Airports ${na}, runways ${nr}, navaids ${nn}`);
  });
  tx();
  db.close();
  console.log("navdata.db ready (OurAirports, public domain).");
}

main().catch((e) => { console.error(e); process.exit(1); });
