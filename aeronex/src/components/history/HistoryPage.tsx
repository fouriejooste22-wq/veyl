"use client";
import { useMemo, useState } from "react";
import { Download, Plus, Pencil, Trash2, BookOpen } from "lucide-react";
import { api, useApi, download } from "@/lib/client";
import type { LogEntry, logStats } from "@/lib/logbook";
import type { UserSettings } from "@/lib/settings";
import { Panel, Stat, Notice, Empty, Field, Spinner, parseHhmm, fmtDur, fmtNum, fmtUtc } from "../ui";

type Stats = ReturnType<typeof logStats>;

const blank = (): LogEntry => ({
  id: "", date: new Date().toISOString().slice(0, 10), flightNumber: "", aircraftType: "", aircraftName: "", registration: "",
  departure: "", destination: "", offBlock: null, onBlock: null, durationMin: 0, distanceNm: 0, fuelUsedKg: null, landings: 1, simulator: "MSFS 2024", notes: "", planId: null,
});

export function HistoryPage() {
  const { data, error, loading, reload } = useApi<{ entries: LogEntry[]; stats: Stats }>("/api/logbook");
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const unit = st.data?.settings.massUnit ?? "kg";
  const k = unit === "lb" ? 2.2046226 : 1;
  const [edit, setEdit] = useState<LogEntry | null>(null);
  const [q, setQ] = useState("");
  const entries = useMemo(() => {
    const s = q.trim().toUpperCase();
    const list = [...(data?.entries ?? [])].sort((a, b) => b.date.localeCompare(a.date) || (b.offBlock ?? "").localeCompare(a.offBlock ?? ""));
    return s ? list.filter((e) => [e.departure, e.destination, e.aircraftType, e.flightNumber, e.registration, e.aircraftName].some((v) => v?.toUpperCase().includes(s))) : list;
  }, [data, q]);
  const stats = data?.stats;
  const maxMonth = Math.max(1, ...(stats?.byMonth.map((m) => m.minutes) ?? [1]));

  return (
    <div className="space-y-4">
      <Notice kind="info">This is a <b>simulator logbook</b> for flights flown in Microsoft Flight Simulator. It is not an official pilot logbook and cannot be used for licensing, currency or experience requirements.</Notice>
      {error && <Notice kind="error">{error}</Notice>}
      {loading && !data && <Spinner label="Loading logbook" />}
      {stats && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:grid-cols-6">
          <Panel><Stat label="Flights" value={fmtNum(stats.flights)} tone="cyan" /></Panel>
          <Panel><Stat label="Block time" value={fmtDur(stats.totalMin)} /></Panel>
          <Panel><Stat label="Distance" value={fmtNum(stats.totalNm)} unit="NM" /></Panel>
          <Panel><Stat label="Landings" value={fmtNum(stats.landings)} /></Panel>
          <Panel><Stat label="Airports visited" value={fmtNum(stats.airports.length)} /></Panel>
          <Panel><Stat label="Longest flight" value={stats.longest ? `${fmtNum(stats.longest.distanceNm)} NM` : "—"} sub={stats.longest ? `${stats.longest.departure}–${stats.longest.destination}` : undefined} /></Panel>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <Panel title="Flights" right={
          <div className="flex flex-wrap gap-2">
            <input className="input h-8 w-44" placeholder="Filter ICAO / type / flight" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="btn" onClick={() => download("/api/logbook/export?format=csv")}><Download className="size-4" />CSV</button>
            <button className="btn" onClick={() => download("/api/logbook/export?format=json")}><Download className="size-4" />JSON</button>
            <button className="btn-primary" onClick={() => setEdit(blank())}><Plus className="size-4" />Add flight</button>
          </div>
        } bodyClass="p-0 overflow-x-auto">
          {data && !entries.length ? (
            <div className="p-6"><Empty icon={<BookOpen className="size-6" />} title={q ? "No matching flights" : "No flights logged yet"}>Add a flight manually, or use “Add to simulator logbook” on the Flight Tracking page after landing.</Empty></div>
          ) : (
            <table className="tbl">
              <thead><tr><th>Date</th><th>Flight</th><th>Route</th><th>Aircraft</th><th className="text-right">Off / On (UTC)</th><th className="text-right">Block</th><th className="text-right">Dist NM</th><th className="text-right">Fuel {unit}</th><th className="text-right">Ldg</th><th></th></tr></thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">{e.date}</td>
                    <td className="mono">{e.flightNumber || "—"}</td>
                    <td className="mono font-semibold">{e.departure} → {e.destination}</td>
                    <td><span className="mono">{e.aircraftType}</span> <span className="text-ink-3">{e.registration}</span></td>
                    <td className="mono text-right">{e.offBlock ? fmtUtc(e.offBlock, false) : "—"} / {e.onBlock ? fmtUtc(e.onBlock, false) : "—"}</td>
                    <td className="mono text-right">{fmtDur(e.durationMin)}</td>
                    <td className="mono text-right">{fmtNum(e.distanceNm)}</td>
                    <td className="mono text-right">{e.fuelUsedKg != null ? fmtNum(e.fuelUsedKg * k) : "—"}</td>
                    <td className="mono text-right">{e.landings}</td>
                    <td className="whitespace-nowrap text-right">
                      <button className="btn-ghost" aria-label="Edit" onClick={() => setEdit(e)}><Pencil className="size-3.5" /></button>
                      <button className="btn-ghost" aria-label="Delete" onClick={async () => { if (confirm(`Delete ${e.departure}–${e.destination} on ${e.date}?`)) { await api(`/api/logbook?id=${encodeURIComponent(e.id)}`, { method: "DELETE" }); reload(); } }}><Trash2 className="size-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <div className="space-y-4">
          {edit && <EntryEditor entry={edit} unit={unit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
          {stats && stats.byMonth.length > 0 && (
            <Panel title="Monthly block time">
              <div className="space-y-1.5">
                {stats.byMonth.slice(0, 12).map((m) => (
                  <div key={m.key} className="grid grid-cols-[60px_1fr_70px] items-center gap-2 text-[11.5px]">
                    <span className="mono text-ink-2">{m.key}</span>
                    <div className="h-2 rounded bg-line"><div className="h-2 rounded bg-cyan" style={{ width: `${(m.minutes / maxMonth) * 100}%` }} /></div>
                    <span className="mono text-right">{fmtDur(m.minutes)} · {m.flights}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {stats && stats.byType.length > 0 && (
            <Panel title="By aircraft type" bodyClass="p-0">
              <table className="tbl"><thead><tr><th>Type</th><th className="text-right">Flights</th><th className="text-right">Time</th></tr></thead>
                <tbody>{stats.byType.map((t) => <tr key={t.key}><td className="mono">{t.key}</td><td className="mono text-right">{t.flights}</td><td className="mono text-right">{fmtDur(t.minutes)}</td></tr>)}</tbody></table>
            </Panel>
          )}
          {stats && stats.airports.length > 0 && (
            <Panel title="Airports">
              <div className="flex flex-wrap gap-1.5">{stats.airports.slice(0, 40).map((a) => <a key={a.icao} href={`/airports/${a.icao}`} className="chip mono">{a.icao} <span className="text-ink-3">×{a.visits}</span></a>)}</div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}

function hhmm(iso: string | null) { return iso ? iso.slice(11, 13) + iso.slice(14, 16) : ""; }
function combine(date: string, t: string, after?: string | null): string | null {
  const hm = parseHhmm(t);
  if (!hm || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(`${date}T${hm}:00Z`);
  if (after && d.getTime() < new Date(after).getTime()) d.setUTCDate(d.getUTCDate() + 1); // overnight
  return d.toISOString();
}

function EntryEditor({ entry, unit, onClose, onSaved }: { entry: LogEntry; unit: string; onClose: () => void; onSaved: () => void }) {
  const k = unit === "lb" ? 2.2046226 : 1;
  const [e, setE] = useState<LogEntry>(entry);
  const [off, setOff] = useState(hhmm(entry.offBlock));
  const [on, setOn] = useState(hhmm(entry.onBlock));
  const [fuel, setFuel] = useState(entry.fuelUsedKg != null ? String(Math.round(entry.fuelUsedKg * k)) : "");
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof LogEntry>(key: K, v: LogEntry[K]) => setE((x) => ({ ...x, [key]: v }));
  const offIso = combine(e.date, off);
  const onIso = combine(e.date, on, offIso);
  const computedDur = offIso && onIso ? Math.round((new Date(onIso).getTime() - new Date(offIso).getTime()) / 60e3) : null;
  const save = async () => {
    setErr(null);
    try {
      await api("/api/logbook", { json: { entry: { ...e, departure: e.departure.toUpperCase(), destination: e.destination.toUpperCase(), aircraftType: e.aircraftType.toUpperCase(), offBlock: offIso, onBlock: onIso, durationMin: computedDur ?? e.durationMin, fuelUsedKg: fuel ? Number(fuel) / k : null } } });
      onSaved();
    } catch (x) { setErr((x as Error).message); }
  };
  return (
    <Panel title={entry.id ? "Edit flight" : "Add flight"} right={<button className="btn-ghost" onClick={onClose}>Close</button>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date (UTC)"><input type="date" className="input-mono" value={e.date} onChange={(x) => set("date", x.target.value)} /></Field>
        <Field label="Flight no."><input className="input-mono" value={e.flightNumber} onChange={(x) => set("flightNumber", x.target.value.toUpperCase())} /></Field>
        <Field label="Departure ICAO"><input className="input-mono" maxLength={4} value={e.departure} onChange={(x) => set("departure", x.target.value.toUpperCase())} /></Field>
        <Field label="Destination ICAO"><input className="input-mono" maxLength={4} value={e.destination} onChange={(x) => set("destination", x.target.value.toUpperCase())} /></Field>
        <Field label="Type (ICAO)"><input className="input-mono" value={e.aircraftType} onChange={(x) => set("aircraftType", x.target.value.toUpperCase())} /></Field>
        <Field label="Registration"><input className="input-mono" value={e.registration} onChange={(x) => set("registration", x.target.value.toUpperCase())} /></Field>
        <Field label="Off-block (UTC, HHMM)"><input className="input-mono" inputMode="numeric" maxLength={5} value={off} onChange={(x) => setOff(x.target.value)} /></Field>
        <Field label="On-block (UTC, HHMM)"><input className="input-mono" inputMode="numeric" maxLength={5} value={on} onChange={(x) => setOn(x.target.value)} /></Field>
        <Field label="Block time (min)" hint={computedDur != null ? "From off/on-block times" : undefined}><input className="input-mono" inputMode="numeric" disabled={computedDur != null} value={computedDur ?? e.durationMin} onChange={(x) => set("durationMin", Number(x.target.value) || 0)} /></Field>
        <Field label="Distance NM"><input className="input-mono" inputMode="numeric" value={e.distanceNm} onChange={(x) => set("distanceNm", Number(x.target.value) || 0)} /></Field>
        <Field label={`Fuel used (${unit})`}><input className="input-mono" inputMode="numeric" value={fuel} onChange={(x) => setFuel(x.target.value)} /></Field>
        <Field label="Landings"><input className="input-mono" inputMode="numeric" value={e.landings} onChange={(x) => set("landings", Number(x.target.value) || 0)} /></Field>
        <Field label="Simulator" className="col-span-2"><input className="input" value={e.simulator} onChange={(x) => set("simulator", x.target.value)} /></Field>
        <Field label="Notes" className="col-span-2"><textarea className="input min-h-16" value={e.notes} onChange={(x) => set("notes", x.target.value)} /></Field>
      </div>
      {err && <Notice kind="error" className="mt-3">{err}</Notice>}
      <div className="mt-3 flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></div>
    </Panel>
  );
}
