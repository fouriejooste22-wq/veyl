/** Shared by the Next.js server and the CLI import scripts. */
export const NAV_SCHEMA = `
CREATE TABLE IF NOT EXISTS nav_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS airports (
  icao TEXT PRIMARY KEY, ident TEXT, type TEXT, name TEXT, lat REAL, lon REAL, elev_ft INTEGER,
  continent TEXT, country TEXT, region TEXT, city TEXT, scheduled INTEGER, iata TEXT, local_code TEXT,
  home_link TEXT, wikipedia TEXT, keywords TEXT, tz TEXT
);
CREATE INDEX IF NOT EXISTS airports_iata ON airports(iata);
CREATE INDEX IF NOT EXISTS airports_latlon ON airports(lat, lon);
CREATE INDEX IF NOT EXISTS airports_type ON airports(type);
CREATE TABLE IF NOT EXISTS countries (code TEXT PRIMARY KEY, name TEXT, continent TEXT);
CREATE TABLE IF NOT EXISTS regions (code TEXT PRIMARY KEY, name TEXT, country TEXT);
CREATE TABLE IF NOT EXISTS runways (
  airport TEXT, length_ft INTEGER, width_ft INTEGER, surface TEXT, lighted INTEGER, closed INTEGER,
  le_ident TEXT, le_lat REAL, le_lon REAL, le_elev_ft INTEGER, le_heading_true REAL, le_displaced_ft INTEGER,
  he_ident TEXT, he_lat REAL, he_lon REAL, he_elev_ft INTEGER, he_heading_true REAL, he_displaced_ft INTEGER
);
CREATE INDEX IF NOT EXISTS runways_airport ON runways(airport);
CREATE TABLE IF NOT EXISTS frequencies (airport TEXT, type TEXT, description TEXT, mhz REAL);
CREATE INDEX IF NOT EXISTS freq_airport ON frequencies(airport);
-- Route-usable points. source = 'ourairports' (navaids) or 'navdata' (user-imported AIRAC data)
CREATE TABLE IF NOT EXISTS navpoints (
  ident TEXT NOT NULL, kind TEXT NOT NULL, name TEXT, lat REAL NOT NULL, lon REAL NOT NULL,
  freq TEXT, region TEXT, airport TEXT, country TEXT, elev_ft INTEGER, magvar REAL, channel TEXT, source TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS navpoints_ident ON navpoints(ident);
CREATE INDEX IF NOT EXISTS navpoints_latlon ON navpoints(lat, lon);
CREATE TABLE IF NOT EXISTS airway_segments (
  airway TEXT NOT NULL, seq INTEGER,
  from_ident TEXT NOT NULL, from_region TEXT, from_lat REAL, from_lon REAL,
  to_ident TEXT NOT NULL, to_region TEXT, to_lat REAL, to_lon REAL,
  direction TEXT, level TEXT, base_fl INTEGER, top_fl INTEGER
);
CREATE INDEX IF NOT EXISTS awy_name ON airway_segments(airway);
CREATE INDEX IF NOT EXISTS awy_from ON airway_segments(from_lat, from_lon);
CREATE TABLE IF NOT EXISTS procedures (
  airport TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, transition TEXT NOT NULL, route_type TEXT,
  seq INTEGER, fix TEXT, fix_region TEXT, path_term TEXT, alt_desc TEXT, alt1 TEXT, alt2 TEXT, speed TEXT, course TEXT, dist TEXT, raw TEXT
);
CREATE INDEX IF NOT EXISTS proc_airport ON procedures(airport, kind, name);
CREATE TABLE IF NOT EXISTS proc_runways (airport TEXT, ident TEXT, lat REAL, lon REAL, raw TEXT);
`;

export const USER_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  pass_hash TEXT NOT NULL, created_at TEXT NOT NULL, bridge_token TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS aircraft (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL, json TEXT NOT NULL, result_json TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS logbook (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  json TEXT NOT NULL, flight_date TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tracking (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, json TEXT NOT NULL, updated_at TEXT NOT NULL
);
`;
