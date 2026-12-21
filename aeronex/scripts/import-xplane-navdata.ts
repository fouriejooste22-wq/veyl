/**
 * Import X-Plane 11/12 format navigation data you are licensed to use.
 *
 *   npm run data:xplane -- /path/to/navdata-folder
 *
 * The folder should contain earth_fix.dat, earth_nav.dat, earth_awy.dat and optionally a CIFP/ folder.
 * Typical sources: a Navigraph subscription ("X-Plane 11" / "X-Plane 12" data package) or
 * <X-Plane>/Resources/default data (owners of X-Plane). AERONEX never ships this data.
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { NAV_SCHEMA } from "../src/lib/server/schema";
import { importXplaneNavdata, type ImportFile } from "../src/lib/navdata/importer";

const dir = process.argv[2];
if (!dir || !fs.existsSync(dir)) {
  console.error("Usage: npm run data:xplane -- /path/to/folder-with-earth_fix.dat");
  process.exit(1);
}
const files: ImportFile[] = [];
const walk = (d: string) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/^earth_(fix|nav|awy)\.dat$/i.test(e.name) || (/CIFP/i.test(d) && /^[A-Z0-9]{3,4}\.dat$/i.test(e.name))) files.push({ name: p, text: fs.readFileSync(p, "latin1") });
  }
};
walk(dir);
console.log(`Found ${files.length} files`);
const dataDir = process.env.AERONEX_DATA_DIR || path.join(process.cwd(), "data");
const db = new Database(path.join(dataDir, "navdata.db"));
db.exec(NAV_SCHEMA);
const label = process.argv[3] ?? `X-Plane format data from ${path.basename(path.resolve(dir))}`;
const r = importXplaneNavdata(db, files, label);
console.log(JSON.stringify(r, null, 2));
db.close();
