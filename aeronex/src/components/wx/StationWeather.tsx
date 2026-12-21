"use client";
import { useApi } from "@/lib/client";
import type { Metar, Taf } from "@/lib/weather/types";
import { DataStamp, Notice, Spinner } from "../ui";
import { MetarCard, TafView } from "./MetarCard";

interface MetarResp { metars: Metar[]; source: string; fetchedAt: string; stale: boolean }
interface TafResp { tafs: Taf[]; source: string; fetchedAt: string; stale: boolean }

/** METAR + TAF for a list of stations. Clearly separates "unavailable" from "no report". */
export function StationWeather({ ids, labels, showTaf = true, compact = false }: { ids: string[]; labels?: Record<string, string>; showTaf?: boolean; compact?: boolean }) {
  const list = ids.filter(Boolean);
  const q = list.join(",");
  const m = useApi<MetarResp>(q ? `/api/weather/metar?ids=${q}` : null, { refreshMs: 5 * 60_000 });
  const t = useApi<TafResp>(q && showTaf ? `/api/weather/taf?ids=${q}` : null, { refreshMs: 15 * 60_000 });
  if (!list.length) return null;
  return (
    <div className="space-y-3">
      {m.loading && !m.data && <Spinner label="Fetching METARs…" />}
      {m.error && <Notice kind="error">Live METARs unavailable: {m.error}. No weather is shown rather than estimated data.</Notice>}
      {list.map((id) => {
        const metar = m.data?.metars.find((x) => x.station === id);
        const taf = t.data?.tafs.find((x) => x.station === id);
        return (
          <div key={id} className="space-y-2">
            {metar ? <MetarCard m={metar} label={labels?.[id]} compact={compact} /> : m.data ? (
              <div className="rounded-lg border border-dashed border-line px-3 py-2 text-[12px] text-ink-3"><span className="mono font-semibold text-ink-2">{id}</span>{labels?.[id] ? ` (${labels[id]})` : ""}: no current METAR from AWC (station may not report, or report older than the AWC window).</div>
            ) : null}
            {showTaf && taf && <TafView t={taf} />}
            {showTaf && t.data && !taf && <div className="px-1 text-[11px] text-ink-3">No TAF issued for {id}.</div>}
          </div>
        );
      })}
      {t.error && showTaf && <Notice kind="warn">TAFs unavailable: {t.error}</Notice>}
      {m.data && <DataStamp source={m.data.source} time={m.data.fetchedAt} stale={m.data.stale} />}
    </div>
  );
}
