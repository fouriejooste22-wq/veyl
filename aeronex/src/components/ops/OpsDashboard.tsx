"use client";
import Link from "next/link";
import { Route, Map as MapIcon, CloudSun, FileText, Radar, BookOpen, AlertTriangle, PlaneTakeoff, Database, Settings } from "lucide-react";
import { useActivePlan } from "../shell/ActivePlan";
import { api, useApi } from "@/lib/client";
import type { Metar } from "@/lib/weather/types";
import type { StatusDTO } from "@/lib/dto";
type PlanSummary = { id: string; title: string; departure: string; destination: string; departureTimeUtc: string; updatedAt: string };
import type { LogEntry, logStats } from "@/lib/logbook";
import type { TrackingState } from "@/lib/tracking";
import type { UserSettings } from "@/lib/settings";
import { MetarCard } from "../wx/MetarCard";
import { Panel, Stat, Badge, Notice, Empty, Spinner, DataStamp, fmtUtc, fmtDur, fmtNum } from "../ui";

export function OpsDashboard() {
  const { plan, aircraft, loading, refresh } = useActivePlan();
  const r = plan?.result;
  const ids = plan ? [plan.input.departure, plan.input.destination, plan.input.alternate].filter(Boolean).join(",") : "";
  const wx = useApi<{ metars: Metar[]; source: string; fetchedAt: string; stale: boolean }>(ids ? `/api/weather/metar?ids=${ids}` : null, { refreshMs: 5 * 60e3 });
  const status = useApi<StatusDTO>("/api/status");
  const plans = useApi<{ plans: PlanSummary[] }>("/api/plans");
  const log = useApi<{ entries: LogEntry[]; stats: ReturnType<typeof logStats> }>("/api/logbook");
  const tr = useApi<{ tracking: TrackingState }>("/api/tracking");
  const st = useApi<{ settings: UserSettings }>("/api/settings");
  const k = st.data?.settings.massUnit === "lb" ? 2.2046226 : 1;
  const unit = st.data?.settings.massUnit ?? "kg";
  const metar = (icao: string) => wx.data?.metars.find((m) => m.station === icao);
  const depMin = r ? (new Date(r.times.offBlock).getTime() - Date.now()) / 60e3 : null;

  const quick = [
    { href: "/planner", label: "New flight plan", icon: Route },
    { href: "/briefing", label: "Dispatch briefing", icon: FileText },
    { href: "/weather", label: "Weather centre", icon: CloudSun },
    { href: "/map", label: "Navigation map", icon: MapIcon },
    { href: "/tracking", label: "Track flight", icon: Radar },
    { href: "/history", label: "Logbook", icon: BookOpen },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Panel title="Active flight" right={plan && <Link href="/planner" className="text-[11.5px] text-cyan">Open in planner →</Link>}>
          {loading ? <Spinner /> : !plan ? (
            <Empty icon={<PlaneTakeoff className="size-6" />} title="No active flight">Create or activate a plan in the <Link href="/planner" className="text-cyan">Flight Planner</Link>, or import your latest SimBrief OFP there.</Empty>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <div className="mono text-3xl font-bold tracking-tight">{plan.input.departure} <span className="text-magenta">→</span> {plan.input.destination}</div>
                <div className="text-[12.5px] text-ink-2">
                  <div><span className="mono text-ink">{plan.input.callsign || plan.input.flightNumber || "—"}</span> · {aircraft?.name ?? plan.input.aircraftId} {aircraft?.registration && <span className="mono">{aircraft.registration}</span>}</div>
                  <div>Alternate <span className="mono">{plan.input.alternate || "none"}</span> · FL{plan.input.cruiseFl} · {plan.input.flightRules}</div>
                </div>
                <div className="ml-auto flex gap-2">
                  {tr.data?.tracking.status && <Badge tone={tr.data.tracking.status === "ENROUTE" ? "cyan" : tr.data.tracking.status === "ARRIVED" ? "good" : "muted"}>{tr.data.tracking.status}</Badge>}
                  {depMin != null && depMin > 0 && depMin < 24 * 60 && <Badge tone="muted">Off-block in {fmtDur(depMin)}</Badge>}
                </div>
              </div>
              {r ? (
                <>
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <Stat label="Off-block" value={fmtUtc(r.times.offBlock, false)} sub={r.times.offBlock.slice(0, 10)} />
                    <Stat label="Arrival (on-block)" value={fmtUtc(r.times.onBlock, false)} sub={`Block ${fmtDur(r.times.blockTimeMin)}`} />
                    <Stat label="Distance" value={fmtNum(r.profile.totalDistNm)} unit="NM" sub={`Air ${fmtDur(r.times.airTimeMin)}`} />
                    <Stat label="Block fuel" value={fmtNum(r.fuel.blockKg * k)} unit={unit} tone="cyan" sub={`Trip ${fmtNum(r.fuel.tripKg * k)}`} />
                  </div>
                  <div className="mono truncate rounded-md border border-line bg-bg-2 px-3 py-2 text-[12px] text-ink-2" title={plan.input.route}>{plan.input.route || "DCT"}</div>
                  {r.warnings.length > 0 && (
                    <div className="space-y-1">{r.warnings.slice(0, 4).map((w, i) => <div key={i} className="flex items-start gap-2 text-[12px] text-warn"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{w}</div>)}{r.warnings.length > 4 && <Link href="/briefing" className="text-[11.5px] text-cyan">+{r.warnings.length - 4} more in briefing</Link>}</div>
                  )}
                </>
              ) : <Notice kind="warn">This plan has not been calculated — open it in the planner and press Calculate.</Notice>}
            </div>
          )}
        </Panel>
        <Panel title="Quick actions">
          <div className="grid grid-cols-2 gap-2">
            {quick.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className="flex items-center gap-2 rounded-lg border border-line bg-bg-2 px-3 py-3 text-[12.5px] hover:border-cyan/50 hover:text-cyan"><Icon className="size-4 text-cyan" />{label}</Link>
            ))}
          </div>
        </Panel>
      </div>

      {plan && (
        <Panel title="Current weather" right={wx.data && <DataStamp source={wx.data.source} time={wx.data.fetchedAt} stale={wx.data.stale} />}>
          {wx.loading && !wx.data ? <Spinner label="Fetching METARs" /> : wx.error ? <Notice kind="error">Weather unavailable: {wx.error}</Notice> : (
            <div className="grid gap-3 lg:grid-cols-3">
              {[["Departure", plan.input.departure], ["Destination", plan.input.destination], ["Alternate", plan.input.alternate]].filter(([, i]) => i).map(([l, i]) => {
                const m = metar(i);
                return m ? <MetarCard key={i} m={m} label={l} compact /> : <div key={i} className="rounded-lg border border-line bg-bg-2 p-3 text-[12px]"><div className="label">{l} · <span className="mono">{i}</span></div><div className="mt-1 text-ink-3">No METAR available from the provider for this station.</div></div>;
              })}
            </div>
          )}
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Recent plans" bodyClass="p-0">
          {!plans.data ? <div className="p-4"><Spinner /></div> : !plans.data.plans.length ? <div className="p-4 text-[12px] text-ink-3">No saved plans yet.</div> : (
            <table className="tbl"><tbody>
              {plans.data.plans.slice(0, 6).map((p) => (
                <tr key={p.id}><td className="mono font-semibold">{p.departure}–{p.destination}{p.id === plan?.id && <span className="ml-2"><Badge tone="cyan">ACTIVE</Badge></span>}</td><td className="text-ink-3">{fmtUtc(p.departureTimeUtc)}</td><td className="text-right">{p.id !== plan?.id && <button className="btn-ghost" onClick={async () => { await api(`/api/plans/${p.id}/activate`, { method: "POST" }); await refresh(); tr.reload(); }}>Activate</button>}</td></tr>
              ))}
            </tbody></table>
          )}
        </Panel>
        <Panel title="Simulator logbook" right={<Link href="/history" className="text-[11.5px] text-cyan">Open →</Link>}>
          {!log.data ? <Spinner /> : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Stat label="Flights" value={fmtNum(log.data.stats.flights)} />
                <Stat label="Block time" value={fmtDur(log.data.stats.totalMin)} />
                <Stat label="Distance" value={fmtNum(log.data.stats.totalNm)} unit="NM" />
              </div>
              <div className="mt-3 space-y-1 text-[12px]">
                {[...log.data.entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map((e) => <div key={e.id} className="flex justify-between"><span className="mono">{e.departure}–{e.destination} <span className="text-ink-3">{e.aircraftType}</span></span><span className="text-ink-3">{e.date}</span></div>)}
                {!log.data.entries.length && <div className="text-ink-3">No flights logged yet.</div>}
              </div>
            </>
          )}
        </Panel>
        <Panel title="System status" right={<Link href="/settings" className="text-[11.5px] text-cyan"><Settings className="inline size-3.5" /> Details</Link>}>
          {!status.data ? <Spinner /> : (
            <div className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between"><span className="flex items-center gap-2"><Database className="size-3.5 text-cyan" />Airport DB</span>{status.data.nav.ourairports ? <Badge tone="good">{fmtNum(status.data.nav.ourairports.counts.airports)} airports</Badge> : <Badge tone="bad">Not built</Badge>}</div>
              <div className="flex items-center justify-between"><span className="flex items-center gap-2"><Database className="size-3.5 text-cyan" />AIRAC nav data</span>{status.data.nav.navdata ? <Badge tone="cyan">{status.data.nav.navdata.cycle ? `AIRAC ${status.data.nav.navdata.cycle}` : "Imported"}</Badge> : <Badge tone="warn">Not imported</Badge>}</div>
              {Object.entries(status.data.providers).map(([key, p]) => (
                <div key={key} className="flex items-center justify-between"><span>{p.name}</span>{p.configured ? <Badge tone="muted">{p.auth.startsWith("None") ? "Free" : "Configured"}</Badge> : <Badge tone="muted">Not configured</Badge>}</div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
