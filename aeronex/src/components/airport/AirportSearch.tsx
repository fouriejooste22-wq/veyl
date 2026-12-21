"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { useApi } from "@/lib/client";
import { Panel, Badge, Empty, Spinner, Notice, fmtNum } from "../ui";

interface Res { icao: string; iata: string | null; name: string; city: string; country: string; type: string; elevFt: number | null; lat: number; lon: number }

export function AirportSearch() {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const r = useApi<{ results: Res[] }>(dq.length >= 2 ? `/api/airports/search?q=${encodeURIComponent(dq)}` : null);
  const st = useApi<{ nav: { ourairports: { counts: { airports: number } } | null } }>("/api/status");
  return (
    <Panel title="Airport search" right={st.data?.nav.ourairports ? <span className="text-[11px] text-ink-3">{fmtNum(st.data.nav.ourairports.counts.airports)} airports · OurAirports</span> : null}>
      <div className="relative">
        <Search className="absolute left-3 top-2.5 size-4 text-ink-3" />
        <input autoFocus className="input py-2 pl-9 text-[14px]" placeholder="Search by ICAO, IATA, name, city or country…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {st.data && !st.data.nav.ourairports && <Notice kind="error" className="mt-3">The airport database has not been built. Run <code className="mono">npm run data:ourairports</code> on the server.</Notice>}
      <div className="mt-4">
        {r.loading && <Spinner label="Searching…" />}
        {r.error && <Notice kind="error">{r.error}</Notice>}
        {r.data && (r.data.results.length ? (
          <table className="tbl">
            <thead><tr><th>ICAO</th><th>IATA</th><th>Name</th><th>City</th><th>Country</th><th>Type</th><th className="text-right">Elev ft</th></tr></thead>
            <tbody>
              {r.data.results.map((a) => (
                <tr key={a.icao}>
                  <td><Link href={`/airports/${a.icao}`} className="mono font-semibold text-cyan hover:underline">{a.icao}</Link></td>
                  <td className="mono">{a.iata ?? ""}</td>
                  <td><Link href={`/airports/${a.icao}`} className="hover:underline">{a.name}</Link></td>
                  <td>{a.city}</td><td>{a.country}</td>
                  <td><Badge tone={a.type === "large_airport" ? "cyan" : "default"}>{a.type.replace("_airport", "").replace("_", " ")}</Badge></td>
                  <td className="mono text-right">{fmtNum(a.elevFt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty title={`No airports match “${dq}”`} />)}
        {!dq && <Empty title="Worldwide airport database">Search any of the ~72,000 open airports, heliports and seaplane bases. Detail pages show runways, frequencies, navaids, procedures (with AIRAC data), live METAR/TAF and NOTAM status.</Empty>}
      </div>
    </Panel>
  );
}
