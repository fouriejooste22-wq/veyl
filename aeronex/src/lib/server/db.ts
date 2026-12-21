import "server-only";
import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import { NAV_SCHEMA, USER_SCHEMA } from "./schema";

const DATA_DIR = process.env.AERONEX_DATA_DIR || path.join(/* turbopackIgnore: true */ process.cwd(), "data");

type G = typeof globalThis & { __aeronexNav?: Database.Database; __aeronexUser?: Database.Database };
const g = globalThis as G;

function open(file: string, schema: string): Database.Database {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(path.join(/* turbopackIgnore: true */ DATA_DIR, file));
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(schema);
  return db;
}

/** Navigation / airport database (rebuildable from public & user-licensed sources). */
export function navDb(): Database.Database {
  if (!g.__aeronexNav) g.__aeronexNav = open("navdata.db", NAV_SCHEMA);
  return g.__aeronexNav;
}

/** User accounts, plans, aircraft, logbook. */
export function userDb(): Database.Database {
  if (!g.__aeronexUser) g.__aeronexUser = open("user.db", USER_SCHEMA);
  return g.__aeronexUser;
}

export function navMeta(): Record<string, string> {
  const rows = navDb().prepare("SELECT key, value FROM nav_meta").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
