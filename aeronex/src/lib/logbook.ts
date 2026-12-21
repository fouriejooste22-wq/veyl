/** Simulator logbook — NOT an official pilot licensing logbook. */
export interface LogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  flightNumber: string;
  aircraftType: string;
  aircraftName: string;
  registration: string;
  departure: string;
  destination: string;
  offBlock: string | null; // ISO
  onBlock: string | null;
  durationMin: number;
  distanceNm: number;
  fuelUsedKg: number | null;
  landings: number;
  simulator: string;
  notes: string;
  planId: string | null;
}

export function logStats(entries: LogEntry[]) {
  const totalMin = entries.reduce((a, e) => a + (e.durationMin || 0), 0);
  const totalNm = entries.reduce((a, e) => a + (e.distanceNm || 0), 0);
  const group = (k: (e: LogEntry) => string) => {
    const m = new Map<string, { key: string; flights: number; minutes: number; distanceNm: number }>();
    for (const e of entries) {
      const key = k(e) || "—";
      const r = m.get(key) ?? { key, flights: 0, minutes: 0, distanceNm: 0 };
      r.flights++; r.minutes += e.durationMin || 0; r.distanceNm += e.distanceNm || 0;
      m.set(key, r);
    }
    return [...m.values()].sort((a, b) => b.flights - a.flights || b.minutes - a.minutes);
  };
  const airports = new Map<string, number>();
  for (const e of entries) for (const a of [e.departure, e.destination]) if (a) airports.set(a, (airports.get(a) ?? 0) + 1);
  return {
    flights: entries.length, totalMin, totalNm,
    landings: entries.reduce((a, e) => a + (e.landings ?? 1), 0),
    byType: group((e) => e.aircraftType),
    byMonth: group((e) => e.date.slice(0, 7)).sort((a, b) => b.key.localeCompare(a.key)),
    airports: [...airports.entries()].map(([icao, visits]) => ({ icao, visits })).sort((a, b) => b.visits - a.visits),
    longest: [...entries].sort((a, b) => b.distanceNm - a.distanceNm)[0] ?? null,
  };
}

export function toCsv(entries: LogEntry[]): string {
  const cols: (keyof LogEntry)[] = ["date", "flightNumber", "aircraftType", "aircraftName", "registration", "departure", "destination", "offBlock", "onBlock", "durationMin", "distanceNm", "fuelUsedKg", "landings", "simulator", "notes"];
  const q = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...entries.map((e) => cols.map((c) => q(e[c])).join(","))].join("\n") + "\n";
}
